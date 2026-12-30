"use server"

import { cookies } from "next/headers"
import { z } from "zod"
import { DISTRICTS, RETURN_REASONS } from "@/lib/constants"
import { zEmail, zEmailOptional, zFlag, zOptional, zPhone, zText, zWhole } from "@/lib/fields"
import { normalizePhone } from "@/lib/format"
import { action, publicAction } from "@/server/action"
import { addKitToCart, ensureCart, getCart, readCart, setCartItem } from "@/server/cart"
import { randomToken } from "@/server/crypto"
import { db } from "@/server/db"
import { UserError } from "@/server/errors"
import { publish } from "@/server/events"
import { cancelOrder, findMyOrder, orderPath, placeOrder, quoteCart } from "@/server/orders"
import { startPayment, submitManualPayment } from "@/server/payments"
import { clientIp, rateLimit } from "@/server/rate-limit"
import { getSettings } from "@/server/settings"

const id = z.string().min(1).max(60)
const limitByIp = async (what: string, max: number, seconds: number) => rateLimit(`${what}:${await clientIp()}`, max, seconds)

// ── Cart ─────────────────────────────────────────────────────────────

export const addToCart = publicAction(z.object({ productId: id, variantId: z.string().max(60).default(""), qty: zWhole(1, 9999).default(1) }), async ({ productId, variantId, qty }) => {
  await setCartItem(await ensureCart(), productId, variantId, qty, "add")
})

export const addKit = publicAction(z.object({ bannerId: id }), async ({ bannerId }) => {
  const banner = await db.banner.findFirst({ where: { id: bannerId, placement: "HOME_KIT", isActive: true } })
  if (!banner) throw new UserError("This parts list is no longer available.")
  await addKitToCart(await ensureCart(), banner.products)
})

export const setCartQty = publicAction(z.object({ productId: id, variantId: z.string().max(60), qty: zWhole(0, 9999) }), async ({ productId, variantId, qty }) => {
  const cartId = await ensureCart()
  if (qty === 0) await db.cartItem.deleteMany({ where: { cartId, productId, variantId } })
  else await setCartItem(cartId, productId, variantId, qty, "set")
})

export const applyCoupon = publicAction(z.object({ code: zText("a code", 40) }), async ({ code }, user) => {
  await limitByIp("coupon", 40, 600)
  const cartId = await ensureCart()
  await db.cart.update({ where: { id: cartId }, data: { couponCode: code.toUpperCase() } })
  const cart = await readCart(cartId, db, user?.id)
  if (cart?.coupon?.problem) {
    await db.cart.update({ where: { id: cartId }, data: { couponCode: null } })
    throw new UserError(cart.coupon.problem, { code: cart.coupon.problem })
  }
})
export const removeCoupon = publicAction(z.object({}), async () => {
  await db.cart.update({ where: { id: await ensureCart() }, data: { couponCode: null } })
})

export const toggleWishlist = action("user", z.object({ productId: id }), async ({ productId }, user) => {
  const removed = await db.wishlistItem.deleteMany({ where: { userId: user.id, productId } })
  if (!removed.count) await db.wishlistItem.create({ data: { userId: user.id, productId } })
  return { saved: !removed.count }
})

// ── Checkout ─────────────────────────────────────────────────────────

const district = z.string().refine((d) => (DISTRICTS as readonly string[]).includes(d), "Choose your district.")

export const getQuote = publicAction(z.object({ district, pickupPointId: z.string().default(""), useWallet: zFlag }), async (input, user) => {
  const cart = await getCart()
  if (!cart?.lines.length) throw new UserError("Your cart is empty.")
  const q = await quoteCart(db, cart, input, user?.id, await getSettings())
  return { discount: q.discount, shippingFee: q.shippingFee, eta: q.eta, tax: q.tax, walletUsed: q.walletUsed, total: q.total, methods: q.methods }
})

const checkoutSchema = z
  .object({
    name: zText("the name of the person receiving it", 80), phone: zPhone, email: zEmailOptional, delivery: z.enum(["ship", "pickup"]).default("ship"),
    line1: zOptional(200), area: zOptional(80), district, note: zOptional(500), method: z.string().default(""), pickupPointId: z.string().default(""), useWallet: zFlag, seen: z.number().int().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.delivery === "ship" && v.line1.length < 5) ctx.addIssue({ code: "custom", path: ["line1"], message: "Enter the house, road and anything that helps the courier." })
    if (v.delivery === "ship" && !v.area) ctx.addIssue({ code: "custom", path: ["area"], message: "Enter the area or upazila." })
    if (v.delivery === "pickup" && !v.pickupPointId) ctx.addIssue({ code: "custom", path: ["pickupPointId"], message: "Choose where to collect it." })
  })

export const checkout = publicAction(checkoutSchema, async (input, user) => {
  await limitByIp("checkout", 60, 3600)
  const { delivery, ...details } = input
  const order = await placeOrder({ ...details, pickupPointId: delivery === "pickup" ? input.pickupPointId : undefined }, user, await ensureCart())
  if (user && delivery === "ship" && !(await db.address.count({ where: { userId: user.id } }))) {
    await db.address.create({ data: { userId: user.id, name: input.name, phone: input.phone, line1: input.line1, area: input.area, district: input.district, isDefault: true } })
  }
  // The order is already saved. If the payment page cannot open, the customer can pay from the order page.
  const goTo = await startPayment(order).catch(() => `${orderPath(order.code)}&payment=failed`)
  return { goTo }
})

// ── After the order ──────────────────────────────────────────────────

const orderRef = { code: z.string().max(30), key: z.string().max(200).default("") }
async function mine(code: string, key: string) {
  const order = await findMyOrder(code, key)
  if (!order) throw new UserError("We could not find that order.")
  return order
}

export const payOrder = publicAction(z.object(orderRef), async ({ code, key }) => {
  await limitByIp("pay", 60, 3600)
  return { goTo: await startPayment(await mine(code, key)) }
})
export const sendTransactionId = publicAction(z.object({ ...orderRef, txnId: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,30}$/, "Enter the transaction ID from the payment message.") }), async ({ code, key, txnId }) => {
  await limitByIp("txn", 30, 3600)
  await submitManualPayment(await mine(code, key), txnId)
})
export const cancelMyOrder = publicAction(z.object({ ...orderRef, reason: zOptional(200) }), async ({ code, key, reason }) => {
  const order = await mine(code, key)
  if (!["PENDING", "CONFIRMED"].includes(order.status)) throw new UserError("This order is already packed. Contact us and we will see what we can do.")
  await cancelOrder(order.id, reason || "Cancelled by the customer", { name: order.name })
})
export const trackOrder = publicAction(z.object({ code: zText("your order number", 30), phone: zPhone }), async ({ code, phone }) => {
  await limitByIp("track", 30, 900)
  const order = await db.order.findUnique({ where: { code: code.toUpperCase().replace(/^(?!VD-)/, "VD-") } })
  if (!order || order.phone !== phone) throw new UserError("No order matches that number and phone. Check both and try again.")
  return { goTo: orderPath(order.code) }
})

export const requestReturn = action("user", z.object({ itemId: id, qty: zWhole(1), reason: z.enum(RETURN_REASONS as [string, ...string[]], "Choose a reason."), details: zText("what is wrong", 1000) }), async (input, user) => {
  const { returns } = await getSettings()
  const item = await db.orderItem.findFirst({ where: { id: input.itemId, order: { userId: user.id } }, include: { shipment: true, returns: true, order: true } })
  if (!item || item.shipment.status !== "DELIVERED" || !item.shipment.deliveredAt) throw new UserError("Only delivered items can be returned.")
  if (!returns.enabled || Date.now() - item.shipment.deliveredAt.getTime() > returns.windowDays * 86400_000) throw new UserError(`Returns are open for ${returns.windowDays} days after delivery. Contact us about a warranty claim.`)
  const already = item.returns.filter((r) => r.status !== "REJECTED").reduce((n, r) => n + r.qty, 0)
  if (input.qty > item.qty - already) throw new UserError("You have already asked to return this item.")
  await db.returnRequest.create({ data: { orderId: item.orderId, orderItemId: item.id, userId: user.id, qty: input.qty, reason: input.reason, details: input.details } })
  publish("staff", { type: "return", title: `Return requested for ${item.order.code}`, href: "/admin/returns" })
})

// ── Reviews, questions, messages ─────────────────────────────────────

export const writeReview = action("user", z.object({ productId: id, rating: zWhole(1, 5), body: zText("a few words about it", 1500) }), async ({ productId, rating, body }, user) => {
  const bought = await db.orderItem.count({ where: { productId, order: { userId: user.id }, shipment: { status: "DELIVERED" } } })
  if (!bought) throw new UserError("You can review a product once it has been delivered to you.")
  const data = { rating, body, status: "PENDING" }
  await db.review.upsert({ where: { productId_userId: { productId, userId: user.id } }, create: { productId, userId: user.id, ...data }, update: data })
})
export const askQuestion = action("user", z.object({ productId: id, body: zText("your question", 500) }), async ({ productId, body }, user) => {
  await rateLimit(`question:${user.id}`, 10, 3600)
  const { product } = await db.question.create({ data: { productId, userId: user.id, body }, include: { product: { select: { name: true, sellerId: true } } } })
  publish(product.sellerId ? `seller:${product.sellerId}` : "staff", { type: "message", title: `Question about ${product.name}`, href: product.sellerId ? "/seller/questions" : "/admin/questions" })
})

export const sendMessage = publicAction(z.object({ name: zText("your name", 80), contact: zText("an email address or phone number", 120), subject: zText("a subject", 120), body: zText("your message", 3000), orderCode: zOptional(30) }), async (input, user) => {
  await limitByIp("contact", 20, 3600)
  const phone = normalizePhone(input.contact)
  const email = zEmail.safeParse(input.contact)
  if (!phone && !email.success) throw new UserError("Enter an email address or a mobile number so we can answer.", { contact: "Enter an email address or a mobile number." })
  await db.conversation.create({
    data: {
      subject: input.subject, name: input.name, userId: user?.id, email: email.success ? email.data : user?.email, phone: phone ?? user?.phone, orderCode: input.orderCode || null,
      messages: { create: { fromStaff: false, authorName: input.name, body: input.body } },
    },
  })
  publish("staff", { type: "message", title: `Message from ${input.name}`, href: "/admin/inbox" })
})

export const subscribe = publicAction(z.object({ email: zEmail }), async ({ email }) => {
  await limitByIp("subscribe", 30, 3600)
  await db.subscriber.upsert({ where: { email }, create: { email, token: randomToken() }, update: { isActive: true } })
})
export const unsubscribe = publicAction(z.object({ token: z.string().min(10).max(100) }), async ({ token }) => {
  const person = await db.subscriber.findUnique({ where: { token } })
  if (!person) return
  await db.subscriber.update({ where: { token }, data: { isActive: false } })
  await db.user.updateMany({ where: { email: person.email }, data: { marketingOptIn: false } })
})
export const dismissAnnouncement = publicAction(z.object({ text: z.string().max(2000) }), async ({ text }) => {
  ;(await cookies()).set("vendora_seen", text.slice(0, 60), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 30 * 86400 })
})
