import type { Order, Prisma } from "@prisma/client"
import { STATUS_LABEL, type ShipmentStatus } from "@/lib/constants"
import { money } from "@/lib/format"
import { deriveOrderStatus, isPrepaid, nextStatuses } from "@/lib/order-status"
import { paidFor, splitAmount, stillDue, totals } from "@/lib/pricing"
import { currentUser, can, type SessionUser } from "./auth"
import { priceLine, readCart, shippingFor, type CartLine, type CartView } from "./cart"
import { liveDeal } from "./catalog"
import { shortCode, sign, verifySignature } from "./crypto"
import { db, type Tx } from "./db"
import { env } from "./env"
import { UserError } from "./errors"
import { publish } from "./events"
import { later, notify } from "./notify"
import { getSettings, type Settings } from "./settings"

// ── Links that let a guest open their own order ──────────────────────

export const orderKey = (code: string) => sign("order", code)
export const orderKeyValid = (code: string, key?: string | null) => verifySignature("order", code, key)
export const orderPath = (code: string) => `/order/${code}?key=${orderKey(code)}`

/** The order, if this visitor may see it: its owner, staff who handle orders, or anyone holding the signed link. */
export async function findMyOrder(code: string, key?: string | null) {
  const order = await db.order.findUnique({
    where: { code: code.toUpperCase() },
    include: {
      shipments: { include: { items: { include: { product: { select: { slug: true } }, returns: true } }, seller: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
      events: { where: { isPublic: true }, orderBy: { createdAt: "desc" } }, payments: { orderBy: { createdAt: "desc" } }, pickupPoint: true,
    },
  })
  if (!order) return null
  if (orderKeyValid(order.code, key)) return order
  const user = await currentUser()
  return user && (order.userId === user.id || can(user, "orders")) ? order : null
}

// ── Stock ────────────────────────────────────────────────────────────

type StockMove = { productId: string; variantId?: string | null; delta: number; reason: string; reference?: string; note?: string; actorName?: string }

/** The only function that changes stock. Taking stock fails if somebody else got there first. */
export async function moveStock(tx: Tx, m: StockMove): Promise<{ name: string; low: boolean } | null> {
  const enough = m.delta < 0 ? { stock: { gte: -m.delta } } : {}
  const data = { stock: { increment: m.delta } }
  let variant: { name: string; stock: number } | null = null
  if (m.variantId) {
    const done = await tx.productVariant.updateMany({ where: { id: m.variantId, productId: m.productId, ...enough }, data })
    if (!done.count && m.delta > 0) return null // the option was deleted since; nothing to put back
    if (!done.count) throw new UserError("One of your items sold out while you were checking out. Review your cart and try again.")
    variant = await tx.productVariant.findUniqueOrThrow({ where: { id: m.variantId }, select: { name: true, stock: true } })
    await tx.product.update({ where: { id: m.productId }, data })
  } else {
    // The order is older than the product's options, so there is no option to put these pieces back into.
    if (m.delta > 0 && (await tx.productVariant.count({ where: { productId: m.productId } }))) return null
    const done = await tx.product.updateMany({ where: { id: m.productId, ...enough }, data })
    if (!done.count) throw new UserError("One of your items sold out while you were checking out. Review your cart and try again.")
  }
  const product = await tx.product.findUniqueOrThrow({ where: { id: m.productId }, select: { name: true, stock: true, lowStockAt: true } })
  await tx.stockMovement.create({
    data: {
      productId: m.productId, variantId: m.variantId || null, variantName: variant?.name, delta: m.delta, balance: variant?.stock ?? product.stock,
      reason: m.reason, reference: m.reference, note: m.note, actorName: m.actorName,
    },
  })
  const before = product.stock - m.delta
  return { name: product.name, low: m.delta < 0 && product.stock <= product.lowStockAt && before > product.lowStockAt }
}

// ── Placing an order ─────────────────────────────────────────────────

export function paymentMethods(s: Settings, total: number, codAllowed: boolean): string[] {
  const { bkash, sslcommerz, checkout } = s
  return [
    checkout.codEnabled && codAllowed && total <= checkout.codMaxOrder && "COD",
    bkash.enabled && bkash.appKey && bkash.appSecret && bkash.username && bkash.password && "BKASH",
    sslcommerz.enabled && sslcommerz.storeId && sslcommerz.storePassword && "SSLCOMMERZ",
    checkout.manualEnabled && checkout.manualInstructions && "MANUAL",
    env.testPayments && "TEST",
  ].filter((m): m is string => Boolean(m))
}

export type Contact = { name: string; phone: string; email?: string | null; line1: string; area: string; district: string }
/** `seen` is the total the customer was shown. If it is no longer right, the order is not placed. */
export type CheckoutInput = Contact & { note?: string; method: string; pickupPointId?: string; useWallet?: boolean; seen?: number }

/** Works out delivery, credit and totals. Checkout shows this, and placing the order repeats it inside the transaction. */
export async function quoteCart(client: Tx, cart: CartView, input: Pick<CheckoutInput, "district" | "pickupPointId" | "useWallet">, userId: string | undefined, s: Settings) {
  const discount = cart.coupon?.discount ?? 0
  const pickup = input.pickupPointId ? await client.pickupPoint.findFirst({ where: { id: input.pickupPointId, isActive: true } }) : null
  if (input.pickupPointId && !pickup) throw new UserError("That pickup point is closed. Choose another one.")
  const zone = pickup ? null : await shippingFor(input.district, cart.subtotal - discount, client)
  const shippingFee = !zone || cart.coupon?.freeShipping ? 0 : zone.fee
  const useWallet = userId && s.checkout.walletEnabled && input.useWallet
  const walletBalance = useWallet ? (await client.user.findUniqueOrThrow({ where: { id: userId }, select: { walletBalance: true } })).walletBalance : 0
  const sum = totals({ subtotal: cart.subtotal, discount, shippingFee, tax: s.tax, walletBalance })
  return { discount, pickup, eta: zone?.eta ?? null, freeOver: zone?.freeOver ?? null, shippingFee, ...sum, methods: paymentMethods(s, sum.total, zone?.codAllowed ?? true) }
}

const PAY_FIRST = ["BKASH", "SSLCOMMERZ", "MANUAL", "TEST"]
/** How long unpaid items stay reserved. Sending money by hand and typing in the ID takes people longer. */
const holdUntil = (method: string, { checkout }: Settings) => new Date(Date.now() + (method === "MANUAL" ? Math.max(checkout.unpaidMinutes, 1440) : checkout.unpaidMinutes) * 60000)

/** Writes the order, one parcel per seller, and takes the stock. Runs inside the caller's transaction. */
async function writeOrder(tx: Tx, data: Omit<Prisma.OrderUncheckedCreateInput, "code">, lines: CartLine[], defaults: { commissionBps: number; reason: string; status: ShipmentStatus; actorName?: string }) {
  const order = await tx.order.create({ data: { ...data, code: `VD-${shortCode()}` } })
  const groups = new Map<string | null, CartLine[]>()
  for (const line of lines) groups.set(line.sellerId, [...(groups.get(line.sellerId) ?? []), line])
  const parcels = [...groups]
  const weights = parcels.map(([, ls]) => ls.reduce((sum, l) => sum + l.lineTotal, 0))
  const due = splitAmount(order.total, weights)
  const wallet = splitAmount(order.walletUsed, weights)
  for (const [i, [sellerId, own]] of parcels.entries()) {
    await tx.shipment.create({
      data: {
        orderId: order.id, sellerId, status: defaults.status, amount: due[i], walletAmount: wallet[i],
        ...(defaults.status === "DELIVERED" ? { deliveredAt: new Date() } : {}),
        items: {
          create: own.map((l) => ({
            orderId: order.id, productId: l.productId, variantId: l.variantId || null, sellerId, name: l.name, variantName: l.variantName, sku: l.sku, image: l.image,
            unitPrice: l.unitPrice, costPrice: l.costPrice, qty: l.qty, lineTotal: l.lineTotal, commissionBps: sellerId ? (l.sellerCommission ?? defaults.commissionBps) : 0,
          })),
        },
      },
    })
  }
  const low: string[] = []
  for (const l of lines) {
    const moved = await moveStock(tx, { productId: l.productId, variantId: l.variantId, delta: -l.qty, reason: defaults.reason, reference: order.code, actorName: defaults.actorName })
    if (moved?.low) low.push(moved.name)
    await tx.product.update({ where: { id: l.productId }, data: { soldCount: { increment: l.qty } } })
  }
  return { order, low, sellerIds: parcels.map(([id]) => id).filter((id): id is string => Boolean(id)) }
}

function announce({ order, low, sellerIds }: { order: Order; low: string[]; sellerIds: string[] }) {
  publish("staff", { type: "order", title: `New order ${order.code}, ${money(order.total + order.walletUsed)}`, href: `/admin/orders/${order.code}` })
  for (const id of sellerIds) publish(`seller:${id}`, { type: "order", title: `New order ${order.code}`, href: "/seller/orders" })
  for (const name of low) publish("staff", { type: "stock", title: `${name} is running low`, href: "/admin/inventory?low=1" })
}

export async function placeOrder(input: CheckoutInput, user: SessionUser | null, cartId: string): Promise<Order> {
  const s = await getSettings()
  if (!user && !s.checkout.guestCheckout) throw new UserError("Sign in to place an order.")

  const placed = await db.$transaction(async (tx) => {
    const cart = await readCart(cartId, tx, user?.id)
    if (!cart?.lines.length) throw new UserError("Your cart is empty.")
    const bad = cart.lines.find((l) => l.problem)
    if (bad) throw new UserError(`${bad.name}: ${bad.problem}`)
    if (cart.subtotal < s.checkout.minOrder) throw new UserError(`The smallest order we accept is ${money(s.checkout.minOrder)}.`)
    if (cart.coupon?.problem) throw new UserError(`${cart.coupon.code}: ${cart.coupon.problem}`)

    const { discount, pickup, shippingFee, methods, ...sum } = await quoteCart(tx, cart, input, user?.id, s)
    if (input.seen != null && input.seen !== sum.total) throw new UserError(`The total changed from ${money(input.seen)} to ${money(sum.total)} while this page was open. Check it, then order again.`)
    const method = sum.total === 0 ? "WALLET" : input.method
    if (method !== "WALLET" && !methods.includes(method)) throw new UserError("Choose a payment method that is available for this order.")
    if (method === "WALLET" && sum.total > 0) throw new UserError("Your store credit does not cover the full amount. Choose how to pay the rest.")

    if (cart.coupon?.id) {
      const used = await tx.coupon.updateMany({ where: { id: cart.coupon.id, OR: [{ usageLimit: null }, { usedCount: { lt: db.coupon.fields.usageLimit } }] }, data: { usedCount: { increment: 1 } } })
      if (!used.count) throw new UserError("That code was just used up. Remove it to continue.")
    }
    const paid = method === "WALLET"
    const result = await writeOrder(tx, {
      userId: user?.id, name: input.name, phone: input.phone, email: input.email || null,
      line1: pickup ? pickup.address : input.line1, area: pickup ? pickup.name : input.area, district: input.district, note: input.note || null, pickupPointId: pickup?.id,
      paymentMethod: method, paymentStatus: paid ? "PAID" : "UNPAID", status: paid ? "CONFIRMED" : "PENDING",
      subtotal: cart.subtotal, discount, shippingFee, tax: sum.tax, walletUsed: sum.walletUsed, total: sum.total, couponCode: cart.coupon?.code,
      expiresAt: PAY_FIRST.includes(method) ? holdUntil(method, s) : null,
    }, cart.lines, { commissionBps: s.sellers.commissionBps, reason: "ORDER", status: paid ? "CONFIRMED" : "PENDING" })

    if (sum.walletUsed > 0) {
      const taken = await tx.user.updateMany({ where: { id: user!.id, walletBalance: { gte: sum.walletUsed } }, data: { walletBalance: { decrement: sum.walletUsed } } })
      if (!taken.count) throw new UserError("Your store credit changed while you were checking out. Try again.")
      await tx.walletEntry.create({ data: { userId: user!.id, amount: -sum.walletUsed, reason: "ORDER", reference: result.order.code } })
    }
    await tx.orderEvent.create({ data: { orderId: result.order.id, message: "Order placed" } })
    await tx.cartItem.deleteMany({ where: { cartId } })
    await tx.cart.update({ where: { id: cartId }, data: { couponCode: null } })
    return result
  })

  announce(placed)
  const { order } = placed
  later(() => notify(order, "orderPlaced", { code: order.code, total: money(order.total), name: order.name, link: env.appUrl + orderPath(order.code) }))
  return order
}

/** Counter sale: paid and handed over on the spot. */
export async function placePosOrder(input: { items: { productId: string; variantId: string; qty: number }[]; discount: number; method: string; name: string; phone: string | null }, staff: SessionUser): Promise<Order> {
  const s = await getSettings()
  const placed = await db.$transaction(async (tx) => {
    const products = await tx.product.findMany({
      where: { id: { in: input.items.map((i) => i.productId) } },
      include: { category: { select: { isActive: true, commissionBps: true } }, seller: { select: { id: true, name: true, status: true, commissionBps: true } }, variants: true, tiers: true, dealItems: liveDeal() },
    })
    const lines = input.items.map((item) => {
      const product = products.find((p) => p.id === item.productId)
      if (!product) throw new UserError("One of the products no longer exists.")
      const line = priceLine({ id: "", variantId: item.variantId, qty: item.qty, product })
      if (line.problem) throw new UserError(`${line.name}: ${line.problem}`)
      return line
    })
    const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0)
    if (input.discount > subtotal) throw new UserError("The discount is larger than the sale.")
    const sum = totals({ subtotal, discount: input.discount, shippingFee: 0, tax: s.tax })
    // Anybody can type a number into their profile. Only a confirmed one links the sale to an account.
    const customer = input.phone ? await tx.user.findFirst({ where: { phone: input.phone, phoneVerifiedAt: { not: null } }, select: { id: true } }) : null
    const result = await writeOrder(tx, {
      userId: customer?.id, name: input.name || "Walk-in customer", phone: input.phone ?? "", line1: "Counter sale", area: "", district: "", channel: "POS",
      paymentMethod: input.method, paymentStatus: "PAID", status: "DELIVERED", subtotal, discount: input.discount, tax: sum.tax, total: sum.total,
    }, lines, { commissionBps: s.sellers.commissionBps, reason: "POS", status: "DELIVERED", actorName: staff.name })
    await tx.payment.create({ data: { orderId: result.order.id, provider: input.method, amount: sum.total, status: "SUCCEEDED" } })
    await tx.orderEvent.create({ data: { orderId: result.order.id, message: "Sold at the counter", actorName: staff.name, isPublic: false } })
    await creditSellers(tx, result.order.code, await tx.orderItem.findMany({ where: { orderId: result.order.id } }))
    return result
  })
  announce(placed)
  return placed.order
}

// ── After the order ──────────────────────────────────────────────────

type SoldItem = { sellerId: string | null; lineTotal: number; commissionBps: number }
async function creditSellers(tx: Tx, orderCode: string, items: SoldItem[]) {
  for (const item of items) {
    if (!item.sellerId) continue
    await tx.sellerEntry.create({ data: { sellerId: item.sellerId, type: "SALE", amount: item.lineTotal, orderCode } })
    const fee = Math.round((item.lineTotal * item.commissionBps) / 10000)
    if (fee) await tx.sellerEntry.create({ data: { sellerId: item.sellerId, type: "COMMISSION", amount: -fee, orderCode } })
  }
}

type SendBy = "WALLET" | "MANUAL"
/** Gives money back as store credit, or records a refund for staff to send by hand. */
async function giveBack(tx: Tx, order: Order, amount: number, to: SendBy, actorName: string) {
  const credit = to === "WALLET" && order.userId
  if (credit) {
    await tx.user.update({ where: { id: order.userId! }, data: { walletBalance: { increment: amount } } })
    await tx.walletEntry.create({ data: { userId: order.userId!, amount, reason: "REFUND", reference: order.code } })
  }
  await tx.payment.create({ data: { orderId: order.id, provider: credit ? "WALLET" : order.paymentMethod, kind: "REFUND", amount, status: credit ? "SUCCEEDED" : "REVIEW" } })
  await tx.orderEvent.create({ data: { orderId: order.id, actorName, message: credit ? `${money(amount)} returned as store credit` : `Refund of ${money(amount)} is being sent` } })
}

const refundStatus = (o: Order) => (o.refunded >= o.total + o.walletUsed ? "REFUNDED" : "PARTLY_REFUNDED")
/** Gives back money that was paid for part of the order, and counts it as refunded. */
async function refund(tx: Tx, order: Order, amount: number, to: SendBy, actorName: string) {
  if (amount <= 0) return
  await giveBack(tx, order, amount, to, actorName)
  const fresh = await tx.order.update({ where: { id: order.id }, data: { refunded: { increment: amount } } })
  await tx.order.update({ where: { id: order.id }, data: { paymentStatus: refundStatus(fresh) } })
}

async function syncOrderStatus(tx: Tx, orderId: string, s: Settings) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { shipments: { include: { items: true } }, user: true } })
  const status = deriveOrderStatus(order.shipments.map((p) => p.status))
  if (status === order.status) return
  const collected = status === "DELIVERED" && order.paymentMethod === "COD" && order.paymentStatus === "UNPAID"
  await tx.order.update({ where: { id: orderId }, data: { status, ...(collected ? { paymentStatus: "PAID" } : {}), ...(status === "CANCELLED" ? { expiresAt: null } : {}) } })
  if (status === "CANCELLED" && order.couponCode) await tx.coupon.updateMany({ where: { code: order.couponCode, usedCount: { gt: 0 } }, data: { usedCount: { decrement: 1 } } })

  if (status === "DELIVERED" && s.referral.enabled && order.user?.referredById) {
    // ponytail: a later return does not take the reward back. Pay it out after the return window if people abuse that.
    const delivered = order.shipments.filter((p) => p.status === "DELIVERED").flatMap((p) => p.items).reduce((sum, i) => sum + i.lineTotal, 0)
    const reward = Math.round((paidFor({ ...order, tax: 0 }, delivered) * s.referral.rewardBps) / 10000)
    if (reward > 0) {
      await tx.user.update({ where: { id: order.user.referredById }, data: { walletBalance: { increment: reward } } })
      await tx.walletEntry.create({ data: { userId: order.user.referredById, amount: reward, reason: "REFERRAL", reference: order.code } })
    }
  }
}

export type ShipmentChange = { to: ShipmentStatus; courier?: string; trackingCode?: string; riderId?: string | null; reason?: string }

export async function moveShipment(shipmentId: string, change: ShipmentChange, actor: { name: string }): Promise<Order> {
  const { to } = change
  const s = await getSettings()
  const order = await db.$transaction(async (tx) => {
    const parcel = await tx.shipment.findUnique({ where: { id: shipmentId }, include: { order: true, items: true, seller: { select: { name: true } } } })
    if (!parcel) throw new UserError("This parcel no longer exists.")
    if (!nextStatuses(parcel.status).includes(to)) throw new UserError(`A parcel that is "${STATUS_LABEL[parcel.status]}" cannot become "${STATUS_LABEL[to]}".`)
    const order = parcel.order
    if (to !== "CANCELLED" && ["BKASH", "SSLCOMMERZ", "MANUAL", "TEST"].includes(order.paymentMethod) && ["UNPAID", "REVIEW"].includes(order.paymentStatus)) {
      throw new UserError("This order has not been paid yet.")
    }
    // Claims the change. A second click, or a colleague doing the same thing, stops here.
    const claimed = await tx.shipment.updateMany({
      where: { id: parcel.id, status: parcel.status },
      data: {
        status: to, courier: change.courier || parcel.courier, trackingCode: change.trackingCode || parcel.trackingCode,
        ...(change.riderId !== undefined ? { riderId: change.riderId } : {}),
        ...(to === "SHIPPED" ? { shippedAt: new Date() } : {}), ...(to === "DELIVERED" ? { deliveredAt: new Date() } : {}),
      },
    })
    if (!claimed.count) throw new UserError("Somebody just updated this parcel. Reload to see the latest.")

    if (to === "DELIVERED") {
      await creditSellers(tx, order.code, parcel.items)
      if (order.paymentMethod === "COD" && parcel.amount > 0) {
        await tx.payment.create({ data: { orderId: order.id, provider: "COD", amount: parcel.amount, status: "SUCCEEDED" } })
        const riderId = change.riderId ?? parcel.riderId
        if (riderId) await tx.riderEntry.create({ data: { riderId, amount: parcel.amount, type: "COLLECTED", orderCode: order.code } })
      }
    }
    if (to === "CANCELLED" || to === "RETURNED") {
      for (const item of parcel.items) {
        if (!item.productId) continue
        await moveStock(tx, { productId: item.productId, variantId: item.variantId, delta: item.qty, reason: to === "CANCELLED" ? "CANCEL" : "RETURN", reference: order.code, actorName: actor.name })
        await tx.product.update({ where: { id: item.productId }, data: { soldCount: { decrement: item.qty } } })
      }
      if (isPrepaid(order)) {
        await refund(tx, order, parcel.amount + parcel.walletAmount, order.userId ? "WALLET" : "MANUAL", actor.name)
      } else {
        // Nothing collected yet: the customer simply owes less, and any credit used goes back.
        const left = await tx.order.update({ where: { id: order.id }, data: { total: { decrement: parcel.amount }, walletUsed: { decrement: parcel.walletAmount } } })
        if (left.refunded > 0) await tx.order.update({ where: { id: order.id }, data: { paymentStatus: refundStatus(left) } })
        if (parcel.walletAmount > 0 && order.userId) {
          await tx.user.update({ where: { id: order.userId }, data: { walletBalance: { increment: parcel.walletAmount } } })
          await tx.walletEntry.create({ data: { userId: order.userId, amount: parcel.walletAmount, reason: "REFUND", reference: order.code } })
        }
      }
      if (change.reason) await tx.order.update({ where: { id: order.id }, data: { cancelReason: change.reason } })
    }
    const parcels = await tx.shipment.count({ where: { orderId: order.id } })
    const via = to === "SHIPPED" && (change.courier || change.trackingCode) ? ` with ${[change.courier, change.trackingCode].filter(Boolean).join(", ")}` : ""
    await tx.orderEvent.create({
      data: { orderId: order.id, actorName: actor.name, message: `${parcels > 1 ? `Parcel from ${parcel.seller?.name ?? s.shop.name}: ` : ""}${STATUS_LABEL[to]}${via}${change.reason ? ` (${change.reason})` : ""}` },
    })
    await syncOrderStatus(tx, order.id, s)
    return tx.order.findUniqueOrThrow({ where: { id: order.id } })
  })
  publish(`order:${order.code}`, { type: "status", title: STATUS_LABEL[order.status] })
  if (["CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"].includes(to)) {
    later(() => notify(order, "orderStatus", { code: order.code, status: STATUS_LABEL[to].toLowerCase(), name: order.name, link: env.appUrl + orderPath(order.code) }))
  }
  return order
}

/** Cancels every parcel that has not left yet. */
export async function cancelOrder(orderId: string, reason: string, actor: { name: string }): Promise<void> {
  const parcels = await db.shipment.findMany({ where: { orderId } })
  if (parcels.some((p) => p.status === "SHIPPED" || p.status === "DELIVERED")) throw new UserError("Part of this order is already on its way, so it can no longer be cancelled.")
  for (const parcel of parcels) if (nextStatuses(parcel.status).includes("CANCELLED")) await moveShipment(parcel.id, { to: "CANCELLED", reason }, actor)
}

/**
 * Marks a charge as paid exactly once, however many times the gateway calls back.
 * Money can also arrive twice, after the order expired, or after one of its parcels was cancelled. Whatever is not owed goes back.
 */
async function settle(tx: Tx, s: Settings, paymentId: string, txnId: string, detail?: string, actorName?: string) {
  const claimed = await tx.payment.updateMany({ where: { id: paymentId, kind: "CHARGE", status: { not: "SUCCEEDED" } }, data: { status: "SUCCEEDED", txnId, detail } })
  const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { order: { include: { payments: true } } } })
  const before = payment.order
  if (!claimed.count) return { order: before as Order, paid: 0, surplus: 0 }
  const due = stillDue(before.total, before.payments.filter((p) => p.id !== paymentId))
  const surplus = Math.max(0, payment.amount - due)
  await tx.orderEvent.create({ data: { orderId: before.id, actorName, message: `Payment of ${money(payment.amount)} received` } })
  if (due > 0) {
    await tx.order.update({ where: { id: before.id }, data: { paymentStatus: before.refunded > 0 ? "PARTLY_REFUNDED" : "PAID", expiresAt: null } })
    await tx.shipment.updateMany({ where: { orderId: before.id, status: "PENDING" }, data: { status: "CONFIRMED" } })
    await syncOrderStatus(tx, before.id, s)
  } else if (["UNPAID", "REVIEW"].includes(before.paymentStatus)) {
    await tx.order.update({ where: { id: before.id }, data: { paymentStatus: "REFUNDED", expiresAt: null } })
  }
  if (surplus > 0) await giveBack(tx, before, surplus, before.userId ? "WALLET" : "MANUAL", actorName ?? s.shop.name)
  return { order: await tx.order.findUniqueOrThrow({ where: { id: before.id } }), paid: payment.amount - surplus, surplus }
}

function announcePayment({ order, paid, surplus }: { order: Order; paid: number; surplus: number }) {
  if (!paid && !surplus) return // the gateway called twice
  publish("staff", { type: "payment", title: surplus ? `${order.code} was paid ${money(surplus)} too much. ${order.userId ? "It was returned as store credit." : "Send it back."}` : `${order.code} paid`, href: `/admin/orders/${order.code}` })
  publish(`order:${order.code}`, { type: "payment", title: "Payment received" })
  if (paid) later(() => notify(order, "paymentReceived", { code: order.code, total: money(paid), name: order.name, link: env.appUrl + orderPath(order.code) }))
}

export async function settleCharge(paymentId: string, txnId: string, detail?: string, actorName?: string): Promise<Order> {
  const s = await getSettings()
  const done = await db.$transaction((tx) => settle(tx, s, paymentId, txnId, detail, actorName))
  announcePayment(done)
  return done.order
}

/** Money that arrived outside the website, for example cash at the shop or a bank transfer. */
export async function recordCharge(orderId: string, provider: string, txnId: string, staff: { name: string }): Promise<{ order: Order; amount: number }> {
  const s = await getSettings()
  const { amount, ...done } = await db.$transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { payments: true } })
    const amount = stillDue(order.total, order.payments)
    if (!amount) throw new UserError("This order is not waiting for a payment.")
    if (txnId && (await tx.payment.count({ where: { provider, txnId } }))) throw new UserError("That transaction ID has already been used.", { txnId: "Already used" })
    // The method changes too. Otherwise the rider would still be told to collect cash.
    await tx.order.update({ where: { id: orderId }, data: { paymentMethod: provider } })
    const { id } = await tx.payment.create({ data: { orderId, provider, amount } })
    return { amount, ...(await settle(tx, s, id, txnId || `staff-${id}`, "Entered by staff", staff.name)) }
  })
  announcePayment(done)
  return { order: done.order, amount }
}

/** Staff could not find this payment. The customer may try again, unless the order was paid another way in the meantime. */
export async function rejectCharge(paymentId: string, staff: { name: string }): Promise<string> {
  const s = await getSettings()
  return db.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id: paymentId }, include: { order: true } })
    if (p?.status !== "REVIEW" || p.kind !== "CHARGE") throw new UserError("This payment has already been dealt with.")
    // The ID moves to the details, so the customer can enter the same one again if we were wrong.
    await tx.payment.update({ where: { id: p.id }, data: { status: "FAILED", txnId: null, detail: `Not found: ${p.txnId ?? p.detail ?? "no ID"}`.slice(0, 300) } })
    const asked = await tx.order.updateMany({ where: { id: p.orderId, paymentStatus: "REVIEW" }, data: { paymentStatus: "UNPAID", expiresAt: holdUntil(p.order.paymentMethod, s) } })
    if (asked.count && p.order.status !== "CANCELLED") await tx.orderEvent.create({ data: { orderId: p.orderId, actorName: staff.name, message: "We could not find your payment. Check the transaction ID and enter it again." } })
    return p.order.code
  })
}

// ── Returns ──────────────────────────────────────────────────────────

export async function resolveReturn(id: string, input: { decision: "APPROVED" | "REJECTED" | "REFUNDED"; amount?: number; method?: "WALLET" | "MANUAL"; restock?: boolean; note?: string }, staff: SessionUser): Promise<void> {
  const from = { APPROVED: ["REQUESTED"], REJECTED: ["REQUESTED", "APPROVED"], REFUNDED: ["REQUESTED", "APPROVED"] }[input.decision]
  const { order } = await db.$transaction(async (tx) => {
    const request = await tx.returnRequest.findUnique({ where: { id }, include: { order: true, item: true } })
    if (!request) throw new UserError("This return no longer exists.")
    const { item, order } = request
    const amount = input.decision === "REFUNDED" ? (input.amount ?? 0) : 0
    const goods = item.unitPrice * request.qty
    const paid = paidFor(order, goods)
    const most = Math.min(paid, order.total + order.walletUsed - order.refunded)
    if (input.decision === "REFUNDED" && (amount > most || (amount <= 0 && most > 0))) throw new UserError(`Enter an amount up to ${money(most)}.`, { amount: `Up to ${money(most)}` })
    const claimed = await tx.returnRequest.updateMany({
      where: { id, status: { in: from } },
      data: { status: input.decision, staffNote: input.note || request.staffNote, refundAmount: amount, refundMethod: input.method ?? "WALLET", resolvedAt: input.decision === "APPROVED" ? null : new Date() },
    })
    if (!claimed.count) throw new UserError("This return has already been dealt with.")
    if (input.decision === "REFUNDED") {
      await refund(tx, order, amount, input.method ?? "WALLET", staff.name)
      await tx.orderItem.update({ where: { id: item.id }, data: { returnedQty: { increment: request.qty } } })
      if (input.restock && item.productId) await moveStock(tx, { productId: item.productId, variantId: item.variantId, delta: request.qty, reason: "RETURN", reference: order.code, actorName: staff.name })
      if (item.sellerId) {
        // Delivery credited the list price, whatever the customer paid. The seller gives back the same share of it.
        const back = paid ? Math.round((goods * amount) / paid) : goods
        await tx.sellerEntry.create({ data: { sellerId: item.sellerId, type: "REFUND", amount: -back, orderCode: order.code } })
        const fee = Math.round((back * item.commissionBps) / 10000)
        if (fee) await tx.sellerEntry.create({ data: { sellerId: item.sellerId, type: "COMMISSION", amount: fee, orderCode: order.code, note: "Commission returned" } })
      }
    } else {
      await tx.orderEvent.create({ data: { orderId: order.id, actorName: staff.name, message: input.decision === "APPROVED" ? "Return approved" : `Return declined${input.note ? `: ${input.note}` : ""}` } })
    }
    return { order }
  })
  publish(`order:${order.code}`, { type: "return", title: "Return updated" })
  const outcome = { APPROVED: "approved", REJECTED: "declined", REFUNDED: "refunded" }[input.decision]
  later(() => notify(order, "returnUpdate", { code: order.code, status: outcome, name: order.name, link: env.appUrl + orderPath(order.code) }))
}

/** Releases stock held by online orders nobody paid for. Runs every few minutes, see instrumentation.ts. */
export async function expireUnpaidOrders(): Promise<number> {
  const stale = await db.order.findMany({ where: { expiresAt: { lt: new Date() }, status: "PENDING", paymentStatus: "UNPAID" }, select: { id: true, code: true }, take: 50 })
  for (const order of stale) await cancelOrder(order.id, "Not paid in time", { name: "System" }).catch((e) => console.error(`[expire] ${order.code}`, e))
  return stale.length
}
