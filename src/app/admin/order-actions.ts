"use server"

import { z } from "zod"
import { DISTRICTS, STATUS_LABEL } from "@/lib/constants"
import { zFlag, zMoney, zMoneyOptional, zOptional, zPhone, zPhoneOptional, zText } from "@/lib/fields"
import { money, plural } from "@/lib/format"
import { action, audit } from "@/server/action"
import { can } from "@/server/auth"
import { liveDeal } from "@/server/catalog"
import { db } from "@/server/db"
import { UserError } from "@/server/errors"
import { cancelOrder, moveShipment, placePosOrder, recordCharge, rejectCharge, resolveReturn, settleCharge } from "@/server/orders"
import { setSellerStatus, settlePayout } from "@/server/sellers"

const id = z.string().min(1)

// ── Parcels ──────────────────────────────────────────────────────────

export const moveParcel = action(
  "orders",
  z.object({ id, to: z.enum(["CONFIRMED", "PACKED", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"]), courier: zOptional(60), trackingCode: zOptional(60), riderId: z.string().optional(), reason: zOptional(200) }),
  async ({ id, riderId, ...v }, user) => {
    if (riderId && !(await db.user.count({ where: { id: riderId, role: "RIDER" } }))) throw new UserError("Choose a rider from the list.")
    const order = await moveShipment(id, { ...v, ...(riderId !== undefined ? { riderId: riderId || null } : {}) }, user)
    await audit(user, "changed", "order", order.id, `${order.code}: ${STATUS_LABEL[v.to]}`)
  },
)

/** Moves our own parcels of several orders at once. Sellers look after theirs. */
export const moveOrders = action("orders", z.object({ ids: z.array(z.string()).max(100).default([]), to: z.enum(["CONFIRMED", "PACKED"]) }), async ({ ids, to }, user) => {
  if (!ids.length) throw new UserError("Tick the orders first.")
  const parcels = await db.shipment.findMany({ where: { orderId: { in: ids }, sellerId: null, status: to === "CONFIRMED" ? "PENDING" : "CONFIRMED" }, include: { order: { select: { code: true } } } })
  const done: string[] = []
  let problem = ""
  for (const p of parcels) {
    try {
      await moveShipment(p.id, { to }, user)
      done.push(p.order.code)
    } catch (e) {
      if (!(e instanceof UserError)) throw e
      problem ||= `${p.order.code}: ${e.message}`
    }
  }
  if (!done.length) throw new UserError(problem || `None of the ticked orders can become “${STATUS_LABEL[to]}” now.`)
  await audit(user, "changed", "orders", null, `${STATUS_LABEL[to]}: ${done.join(", ")}`)
  return { message: `${plural(done.length, "order")} ${to === "CONFIRMED" ? "confirmed" : "packed"}.${problem ? ` Left out: ${problem}` : ""}` }
})

export const cancelWholeOrder = action("orders", z.object({ id, reason: zText("a reason", 200) }), async ({ id, reason }, user) => {
  await cancelOrder(id, reason, user)
  await audit(user, "cancelled", "order", id, reason)
})

export const addOrderNote = action("orders", z.object({ id, body: zText("a note", 1000) }), async ({ id, body }, user) => {
  await db.orderEvent.create({ data: { orderId: id, message: body, isPublic: false, actorName: user.name } })
})

export const editDelivery = action("orders", z.object({ id, name: zText("a name", 80), phone: zPhone, line1: zText("an address", 200), area: zText("an area", 80), district: z.enum(DISTRICTS, "Choose a district.") }), async ({ id, ...data }, user) => {
  if (await db.shipment.count({ where: { orderId: id, status: { in: ["SHIPPED", "DELIVERED"] } } })) throw new UserError("A parcel has already left, so the address cannot be changed here. Call the courier.")
  const order = await db.order.update({ where: { id }, data })
  await db.orderEvent.create({ data: { orderId: id, message: "Delivery details changed", actorName: user.name } })
  await audit(user, "changed", "delivery details", id, order.code)
})

// ── Money ────────────────────────────────────────────────────────────

export const approvePayment = action("payments", z.object({ id }), async ({ id }, user) => {
  const p = await db.payment.findUnique({ where: { id } })
  if (p?.status !== "REVIEW" || p.kind !== "CHARGE") throw new UserError("This payment has already been dealt with.")
  const order = await settleCharge(id, p.txnId ?? id, undefined, user.name)
  await audit(user, "approved", "payment", id, `${order.code}, ${money(p.amount)}`)
})

export const rejectPayment = action("payments", z.object({ id }), async ({ id }, user) => {
  await audit(user, "declined", "payment", id, await rejectCharge(id, user))
})

export const recordPayment = action("payments", z.object({ orderId: id, provider: z.enum(["CASH", "BKASH", "MANUAL", "CARD"]), txnId: zOptional(60) }), async ({ orderId, provider, txnId }, user) => {
  const { order, amount } = await recordCharge(orderId, provider, txnId, user)
  await audit(user, "recorded", "payment", orderId, `${order.code}, ${money(amount)}`)
})

export const settleRefund = action("payments", z.object({ id, txnId: zText("the reference", 60) }), async ({ id, txnId }, user) => {
  const p = await db.payment.findUnique({ where: { id }, include: { order: true } })
  if (p?.status !== "REVIEW" || p.kind !== "REFUND") throw new UserError("This refund has already been sent.")
  if (await db.payment.count({ where: { provider: p.provider, txnId } })) throw new UserError("That reference has already been used.", { txnId: "Already used" })
  await db.payment.update({ where: { id }, data: { status: "SUCCEEDED", txnId } })
  await db.orderEvent.create({ data: { orderId: p.orderId, actorName: user.name, message: `Refund of ${money(p.amount)} sent, reference ${txnId}` } })
  await audit(user, "sent", "refund", id, `${p.order.code}, ${money(p.amount)}`)
})

export const decideReturn = action("orders", z.object({ id, decision: z.enum(["APPROVED", "REJECTED", "REFUNDED"]), amount: zMoneyOptional, method: z.enum(["WALLET", "MANUAL"]).optional(), restock: zFlag.optional(), note: zOptional(300) }), async ({ id, amount, ...v }, user) => {
  await resolveReturn(id, { ...v, amount: amount ?? undefined }, user)
  await audit(user, v.decision.toLowerCase(), "return", id, amount ? money(amount) : v.note)
})

export const takeRiderCash = action("orders", z.object({ riderId: id, amount: zMoney }), async ({ riderId, amount }, user) => {
  await db.$transaction(async (tx) => {
    const held = (await tx.riderEntry.aggregate({ where: { riderId }, _sum: { amount: true } }))._sum.amount ?? 0
    if (amount <= 0 || amount > held) throw new UserError(`This rider holds ${money(held)}.`, { amount: `Up to ${money(held)}` })
    await tx.riderEntry.create({ data: { riderId, amount: -amount, type: "HANDED_OVER" } })
  })
  await audit(user, "received", "rider cash", riderId, money(amount))
})

export const decidePayout = action("payments", z.object({ id, paid: z.boolean(), reference: zOptional(80) }), async ({ id, paid, reference }, user) => {
  if (paid && !reference) throw new UserError("Enter the transaction ID or cheque number.", { reference: "Needed for your records" })
  await settlePayout(id, paid, reference, user)
})

export const decideSeller = action("sellers", z.object({ id, status: z.enum(["ACTIVE", "REJECTED", "SUSPENDED"]) }), ({ id, status }, user) => setSellerStatus(id, status, user))

// ── Counter ──────────────────────────────────────────────────────────

/** Products and their options for the counter and the offer editor. `exact` means the code matched, as when a barcode is scanned. */
export const findProducts = action("staff", z.object({ q: z.string().trim().max(80) }), async ({ q }, user) => {
  if (!can(user, "orders") && !can(user, "marketing") && !can(user, "catalog")) throw new UserError("Your account does not have access to do this.")
  if (!q) return []
  const words = q.split(/\s+/).slice(0, 5)
  const products = await db.product.findMany({
    where: { status: "ACTIVE", OR: [{ sku: q }, { variants: { some: { sku: q } } }, { AND: words.map((w) => ({ OR: [{ name: { contains: w } }, { sku: { contains: w } }] })) }] },
    include: { variants: { where: { isActive: true }, orderBy: { position: "asc" } }, tiers: true, dealItems: liveDeal() }, orderBy: { soldCount: "desc" }, take: 12,
  })
  const code = q.toLowerCase()
  const options = products.flatMap((p) => (p.variants.length ? p.variants : [null]).map((v) => ({
    productId: p.id, variantId: v?.id ?? "", name: p.name, variantName: v?.name ?? null, sku: v?.sku ?? p.sku, image: p.image, stock: v?.stock ?? p.stock, unit: p.unit,
    rule: { price: p.price, dealPrice: p.dealItems[0]?.price, variantPrice: v?.price, tiers: p.tiers.map(({ minQty, price }) => ({ minQty, price })) }, exact: (v?.sku ?? p.sku).toLowerCase() === code,
  })))
  return options.some((o) => o.exact) ? options.filter((o) => o.exact) : options.slice(0, 20)
})

export const posSale = action(
  "orders",
  z.object({ items: z.array(z.object({ productId: id, variantId: z.string(), qty: z.number().int().min(1).max(9999) })).min(1, "Add a product first.").max(200), discount: zMoneyOptional, method: z.enum(["CASH", "CARD", "BKASH", "MANUAL"]), name: zOptional(80), phone: zPhoneOptional }),
  async ({ discount, ...v }, user) => {
    const order = await placePosOrder({ ...v, discount: discount ?? 0 }, user)
    await audit(user, "sold", "at the counter", order.id, `${order.code}, ${money(order.total)}`)
    return { code: order.code, total: order.total }
  },
)
