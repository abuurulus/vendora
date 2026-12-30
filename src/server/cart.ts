import { cache } from "react"
import { cookies } from "next/headers"
import type { Prisma } from "@prisma/client"
import { couponDiscount, couponProblem, unitPrice } from "@/lib/pricing"
import { cookieOptions, currentUser } from "./auth"
import { liveDeal } from "./catalog"
import { randomToken, sha256 } from "./crypto"
import { db, type Tx } from "./db"
import { UserError } from "./errors"

const COOKIE = "vendora_cart"
const DAYS = 60

const itemInclude = () => ({
  product: { include: { category: { select: { isActive: true, commissionBps: true } }, seller: { select: { id: true, name: true, status: true, commissionBps: true } }, variants: true, tiers: true, dealItems: liveDeal() } },
}) satisfies Prisma.CartItemInclude
export type LineSource = Pick<Prisma.CartItemGetPayload<{ include: ReturnType<typeof itemInclude> }>, "id" | "variantId" | "qty" | "product">

/** Prices one line from the database. Nothing about price or stock is ever taken from the browser. */
export function priceLine({ id, variantId, qty, product: p }: LineSource) {
  const variants = p.variants.filter((v) => v.isActive)
  const variant = variantId ? variants.find((v) => v.id === variantId) : undefined
  const available = variant ? variant.stock : p.stock
  const rule = { price: p.price, dealPrice: p.dealItems[0]?.price, variantPrice: variant?.price, tiers: p.tiers }
  const price = unitPrice(rule, qty)
  const next = variant?.price == null ? p.tiers.filter((t) => t.minQty > qty && t.price < price).sort((a, b) => a.minQty - b.minQty)[0] : undefined

  const onSale = p.status === "ACTIVE" && p.category.isActive && (!p.seller || p.seller.status === "ACTIVE")
  let problem: string | null = null
  if (!onSale || (variantId && !variant) || (!variantId && variants.length)) problem = "No longer available. Remove it to continue."
  else if (available <= 0) problem = "Sold out. Remove it to continue."
  else if (qty > available) problem = `Only ${available} left. Lower the quantity to continue.`

  return {
    id, productId: p.id, variantId, name: p.name, variantName: variant?.name ?? null, slug: p.slug, sku: variant?.sku ?? p.sku, image: p.image,
    unit: p.unit, qty, minQty: p.minQty, available, unitPrice: price, listPrice: variant?.price ?? p.price, lineTotal: price * qty, costPrice: variant?.costPrice ?? p.costPrice,
    sellerId: p.seller?.id ?? null, sellerName: p.seller?.name ?? null, sellerCommission: p.seller?.commissionBps ?? p.category.commissionBps ?? null,
    nextBreak: next ? { minQty: next.minQty, price: next.price } : null, problem,
  }
}
export type CartLine = ReturnType<typeof priceLine>

async function findCartId(): Promise<string | null> {
  const user = await currentUser()
  const token = (await cookies()).get(COOKIE)?.value
  if (user) {
    const own = await db.cart.findUnique({ where: { userId: user.id }, select: { id: true } })
    if (own) return own.id
  }
  if (!token) return null
  const guest = await db.cart.findUnique({ where: { tokenHash: sha256(token) }, select: { id: true, userId: true } })
  return guest && (!guest.userId || guest.userId === user?.id) ? guest.id : null
}

/** Finds the visitor's cart or starts one. Sets a cookie, so call it from actions only. */
export async function ensureCart(): Promise<string> {
  const existing = await findCartId()
  if (existing) return existing
  const token = randomToken()
  const user = await currentUser()
  const cart = await db.cart.create({ data: { tokenHash: sha256(token), userId: user?.id } })
  ;(await cookies()).set(COOKIE, token, cookieOptions(DAYS))
  return cart.id
}

/** After sign-in: moves what the visitor picked as a guest into their own cart. */
export async function adoptGuestCart(userId: string): Promise<void> {
  const token = (await cookies()).get(COOKIE)?.value
  const guest = token ? await db.cart.findUnique({ where: { tokenHash: sha256(token) }, include: { items: true } }) : null
  if (!guest || guest.userId) return
  const own = await db.cart.findUnique({ where: { userId }, include: { items: true } })
  if (!own) {
    await db.cart.update({ where: { id: guest.id }, data: { userId } })
    return
  }
  await db.$transaction(async (tx) => {
    for (const item of guest.items) {
      if (own.items.some((i) => i.productId === item.productId && i.variantId === item.variantId)) continue
      await tx.cartItem.create({ data: { cartId: own.id, productId: item.productId, variantId: item.variantId, qty: item.qty } })
    }
    await tx.cart.delete({ where: { id: guest.id } })
  })
}

export async function readCart(id: string, client: Tx = db, userId?: string | null) {
  const cart = await client.cart.findUnique({ where: { id }, include: { items: { orderBy: { createdAt: "asc" }, include: itemInclude() } } })
  if (!cart) return null
  const lines = cart.items.map(priceLine)
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0)
  const coupon = cart.couponCode ? await checkCoupon(cart.couponCode, subtotal, userId, client) : null
  return { id: cart.id, lines, count: lines.reduce((n, l) => n + l.qty, 0), subtotal, coupon, blocked: lines.some((l) => l.problem) }
}
export type CartView = NonNullable<Awaited<ReturnType<typeof readCart>>>

export const getCart = cache(async (): Promise<CartView | null> => {
  const id = await findCartId()
  return id ? readCart(id, db, (await currentUser())?.id) : null
})

export async function checkCoupon(code: string, subtotal: number, userId?: string | null, client: Tx = db) {
  const coupon = await client.coupon.findUnique({ where: { code: code.trim().toUpperCase() } })
  if (!coupon) return { code, id: null, discount: 0, freeShipping: false, problem: "We could not find that code." }
  let problem = couponProblem(coupon, subtotal)
  if (!problem && coupon.perCustomerLimit != null) {
    if (!userId) problem = "Sign in to use this code."
    else if ((await client.order.count({ where: { userId, couponCode: coupon.code, status: { not: "CANCELLED" } } })) >= coupon.perCustomerLimit) problem = "You have already used this code."
  }
  return {
    code: coupon.code, id: coupon.id, problem,
    discount: problem ? 0 : couponDiscount(coupon, subtotal), freeShipping: !problem && coupon.type === "FREE_SHIPPING",
  }
}

export async function setCartItem(cartId: string, productId: string, variantId: string, qty: number, mode: "add" | "set"): Promise<void> {
  const product = await db.product.findUnique({ where: { id: productId }, include: itemInclude().product.include })
  if (!product) throw new UserError("This product is no longer available.")
  const where = { cartId_productId_variantId: { cartId, productId, variantId } }
  const current = await db.cartItem.findUnique({ where })
  const wanted = Math.max(product.minQty, mode === "add" ? (current?.qty ?? 0) + qty : qty)
  const line = priceLine({ id: "", variantId, qty: wanted, product })
  if (!variantId && product.variants.some((v) => v.isActive)) throw new UserError("Choose an option first.")
  if (line.available <= 0) throw new UserError("This product is sold out.")
  if (wanted > line.available) throw new UserError(`Only ${line.available} in stock${current ? `, and you already have ${current.qty} in your cart` : ""}.`)
  if (line.problem) throw new UserError("This product is no longer available.")
  await db.cartItem.upsert({ where, create: { cartId, productId, variantId, qty: wanted }, update: { qty: wanted } })
}

export async function shippingFor(district: string, goods: number, client: Tx = db) {
  const zones = await client.shippingZone.findMany({ where: { isActive: true }, orderBy: { position: "asc" } })
  const names = (list: string) => list.split(",").map((d) => d.trim()).filter(Boolean)
  const zone = zones.find((z) => names(z.districts).includes(district)) ?? zones.find((z) => names(z.districts).length === 0)
  if (!zone) throw new UserError(`We do not deliver to ${district} yet.`)
  return { zone: zone.name, eta: zone.eta, codAllowed: zone.codAllowed, freeOver: zone.freeOver, fee: zone.freeOver != null && goods >= zone.freeOver ? 0 : zone.fee }
}
