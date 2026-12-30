import { beforeAll, describe, expect, it } from "vitest"
import { db } from "@/server/db"
import { cards } from "@/server/catalog"
import { cancelOrder, moveShipment, placeOrder, placePosOrder, recordCharge, rejectCharge, resolveReturn, settleCharge } from "@/server/orders"
import { startPayment, submitManualPayment } from "@/server/payments"
import { saveProduct } from "@/server/products"
import { salesReport } from "@/server/reports"
import { requestPayout, settlePayout } from "@/server/sellers"
import { saveSettings } from "@/server/settings"
import { contact, makeCart, makeProduct, makeSeller, makeUser, shopDefaults, stockOf, unique } from "./helpers"

/** Every case here is a way in which money or stock once went missing or appeared from nowhere. */
const staff = { name: "Tester" }
const fresh = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { payments: true, shipments: { orderBy: { amount: "asc" } } } })
const credit = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id } })).walletBalance
const balance = async (sellerId: string) => (await db.sellerEntry.aggregate({ where: { sellerId }, _sum: { amount: true } }))._sum.amount ?? 0
const lineOf = (orderId: string) => db.orderItem.findFirstOrThrow({ where: { orderId } })

/** Two parcels: 500 taka from a seller and 700 taka from the shop. Delivery is free here to keep the sums readable. */
async function twoParcels(method: string, user: Awaited<ReturnType<typeof makeUser>> | null, over: Record<string, unknown> = {}) {
  const seller = await makeSeller(1000)
  const [a, b] = [await makeProduct({ price: 50000, sellerId: seller.id }), await makeProduct({ price: 70000 })]
  const order = await placeOrder({ ...contact, method, ...over }, user, await makeCart([{ productId: a.id, qty: 1 }, { productId: b.id, qty: 1 }]))
  const parcels = await db.shipment.findMany({ where: { orderId: order.id }, include: { items: true } })
  return { seller, order, theirs: parcels.find((p) => p.sellerId)!, ours: parcels.find((p) => !p.sellerId)! }
}
async function handOver(id: string) {
  for (const to of ["CONFIRMED", "SHIPPED", "DELIVERED"] as const) if ((await db.shipment.findUniqueOrThrow({ where: { id } })).status !== to) await moveShipment(id, { to }, staff)
}
async function giveBackItem(orderId: string, itemId: string, userId: string, amount: number, qty = 1) {
  const request = await db.returnRequest.create({ data: { orderId, orderItemId: itemId, userId, qty, reason: "Does not work" } })
  return resolveReturn(request.id, { decision: "REFUNDED", amount, method: "WALLET", restock: true }, await makeUser("ADMIN"))
}

beforeAll(async () => {
  await shopDefaults()
  await db.shippingZone.updateMany({ data: { fee: 0 } })
  await saveSettings("checkout", { codEnabled: true, guestCheckout: true, walletEnabled: true, manualEnabled: true, manualInstructions: "Send it" })
})

describe("cash on delivery with two parcels", () => {
  it("does not refund a parcel that nobody paid for, even after the other one was refunded", async () => {
    const buyer = await makeUser()
    const { order, theirs, ours } = await twoParcels("COD", buyer)
    await handOver(theirs.id)
    await giveBackItem(order.id, theirs.items[0].id, buyer.id, 50000)
    expect(await credit(buyer.id)).toBe(50000)
    await moveShipment(ours.id, { to: "CONFIRMED" }, staff)
    await moveShipment(ours.id, { to: "SHIPPED" }, staff)
    await moveShipment(ours.id, { to: "RETURNED" }, staff)
    expect(await credit(buyer.id)).toBe(50000)
    expect(await fresh(order.id)).toMatchObject({ total: 50000, refunded: 50000, paymentStatus: "REFUNDED" })
  })

  it("records only what is still owed when the rest is paid another way", async () => {
    const { order, theirs } = await twoParcels("COD", null)
    await handOver(theirs.id)
    await recordCharge(order.id, "BKASH", unique("TXN"), staff)
    const after = await fresh(order.id)
    expect(after.payments.filter((p) => p.kind === "CHARGE" && p.status === "SUCCEEDED").reduce((n, p) => n + p.amount, 0)).toBe(120000)
    expect(after).toMatchObject({ paymentStatus: "PAID", paymentMethod: "BKASH" })
    await expect(recordCharge(order.id, "CASH", "", staff)).rejects.toThrow(/not waiting/)
  })
})

describe("payments that do not match what is owed", () => {
  it("books the money once when two colleagues record it in the same moment", async () => {
    const buyer = await makeUser()
    const { order } = await twoParcels("COD", buyer)
    const both = await Promise.allSettled([recordCharge(order.id, "CASH", "", staff), recordCharge(order.id, "CASH", "", staff)])
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"])
    expect(await credit(buyer.id)).toBe(0)
    expect((await fresh(order.id)).payments).toHaveLength(1)
  })

  it("returns the difference when a parcel was cancelled before the money arrived", async () => {
    const buyer = await makeUser()
    const { order, theirs } = await twoParcels("TEST", buyer)
    await startPayment(order)
    await moveShipment(theirs.id, { to: "CANCELLED" }, staff)
    const [charge] = await db.payment.findMany({ where: { orderId: order.id } })
    expect(charge.amount).toBe(120000)
    await settleCharge(charge.id, unique("TXN"))
    expect(await credit(buyer.id)).toBe(50000)
    expect(await fresh(order.id)).toMatchObject({ total: 70000, refunded: 0, paymentStatus: "PAID", status: "CONFIRMED" })
  })

  it("returns a second payment in full, and a payment for a cancelled order too", async () => {
    const buyer = await makeUser()
    const { order } = await twoParcels("TEST", buyer)
    await startPayment(order)
    await startPayment(order)
    const charges = await db.payment.findMany({ where: { orderId: order.id } })
    for (const c of charges) await settleCharge(c.id, unique("TXN"))
    expect(await credit(buyer.id)).toBe(120000)
    expect(await fresh(order.id)).toMatchObject({ total: 120000, refunded: 0, paymentStatus: "PAID" })

    const guest = (await twoParcels("TEST", null)).order
    await startPayment(guest)
    await cancelOrder(guest.id, "Too slow", staff)
    const [late] = await db.payment.findMany({ where: { orderId: guest.id } })
    await settleCharge(late.id, unique("TXN"))
    const after = await fresh(guest.id)
    expect(after).toMatchObject({ status: "CANCELLED", paymentStatus: "REFUNDED" })
    expect(after.payments.find((p) => p.kind === "REFUND")).toMatchObject({ amount: 120000, status: "REVIEW" })
  })

  it("does not ask for money again when a leftover payment is turned down", async () => {
    const { order } = await twoParcels("MANUAL", null)
    await submitManualPayment(order, unique("TXN").replace(/\W/g, "").toUpperCase())
    await expect(startPayment(await fresh(order.id))).resolves.toContain(order.code)
    const [typed] = await db.payment.findMany({ where: { orderId: order.id } })
    await recordCharge(order.id, "CASH", "", staff)
    await rejectCharge(typed.id, staff)
    expect(await fresh(order.id)).toMatchObject({ paymentStatus: "PAID", expiresAt: null })
  })

  it("lets the customer try again when the only payment was not found", async () => {
    const { order } = await twoParcels("MANUAL", null)
    await submitManualPayment(order, unique("TXN").replace(/\W/g, "").toUpperCase())
    const [typed] = await db.payment.findMany({ where: { orderId: order.id } })
    await rejectCharge(typed.id, staff)
    const after = await fresh(order.id)
    expect(after.paymentStatus).toBe("UNPAID")
    expect(after.expiresAt!.getTime() - Date.now()).toBeGreaterThan(20 * 3600_000)
  })
})

describe("returns of discounted items", () => {
  it("refunds at most what was paid, and takes the seller's whole share back", async () => {
    const [seller, buyer] = [await makeSeller(1000), await makeUser()]
    const p = await makeProduct({ price: 100000, sellerId: seller.id })
    const code = unique("HALF").toUpperCase()
    await db.coupon.create({ data: { code, type: "PERCENT", value: 5000 } })
    const order = await placeOrder({ ...contact, method: "COD" }, buyer, await makeCart([{ productId: p.id, qty: 2 }], code))
    expect(order.total).toBe(100000)
    await handOver((await fresh(order.id)).shipments[0].id)
    expect(await balance(seller.id)).toBe(180000)
    const line = await lineOf(order.id)
    await expect(giveBackItem(order.id, line.id, buyer.id, 100000)).rejects.toThrow(/up to/)
    await db.returnRequest.deleteMany({ where: { orderId: order.id } })
    await giveBackItem(order.id, line.id, buyer.id, 50000)
    expect(await balance(seller.id)).toBe(90000)
    expect(await credit(buyer.id)).toBe(50000)
  })

  it("gives added VAT back as well", async () => {
    await saveSettings("tax", { enabled: true, rateBps: 500, inclusive: false })
    const buyer = await makeUser()
    const p = await makeProduct({ price: 100000 })
    const order = await placeOrder({ ...contact, method: "COD" }, buyer, await makeCart([{ productId: p.id, qty: 1 }]))
    await saveSettings("tax", { enabled: false })
    await handOver((await fresh(order.id)).shipments[0].id)
    await giveBackItem(order.id, (await lineOf(order.id)).id, buyer.id, 105000)
    expect(await fresh(order.id)).toMatchObject({ paymentStatus: "REFUNDED", refunded: 105000 })
  })
})

describe("rewards, payouts and reports", () => {
  it("rewards a referral only for what was really delivered", async () => {
    await saveSettings("referral", { enabled: true, rewardBps: 200 })
    const [friend, buyer] = [await makeUser(), await makeUser()]
    await db.user.update({ where: { id: buyer.id }, data: { referredById: friend.id } })
    const { theirs, ours } = await twoParcels("COD", buyer)
    await moveShipment(ours.id, { to: "CANCELLED" }, staff)
    await handOver(theirs.id)
    await saveSettings("referral", { enabled: false })
    expect(await credit(friend.id)).toBe(1000)
  })

  it("does not pay out money that went back to a customer in the meantime", async () => {
    const [seller, buyer, admin] = [await makeSeller(0), await makeUser(), await makeUser("ADMIN")]
    const p = await makeProduct({ price: 100000, sellerId: seller.id })
    const order = await placeOrder({ ...contact, method: "COD" }, buyer, await makeCart([{ productId: p.id, qty: 1 }]))
    await handOver((await fresh(order.id)).shipments[0].id)
    await db.seller.update({ where: { id: seller.id }, data: { payoutMethod: "BKASH", payoutAccount: "01700000000" } })
    await requestPayout(seller.id, 100000, 0)
    await giveBackItem(order.id, (await lineOf(order.id)).id, buyer.id, 100000)
    const payout = await db.payout.findFirstOrThrow({ where: { sellerId: seller.id } })
    await expect(settlePayout(payout.id, true, "REF", admin)).rejects.toThrow(/has only/)
    expect(await balance(seller.id)).toBe(0)
    await settlePayout(payout.id, false, "Returned", admin)
  })

  it("counts only the discount on goods that customers kept", async () => {
    const from = new Date()
    const [a, b] = [await makeProduct({ price: 900000 }), await makeProduct({ price: 100000, sellerId: (await makeSeller(1000)).id })]
    await db.product.update({ where: { id: a.id }, data: { costPrice: 800000 } })
    const code = unique("TEN").toUpperCase()
    await db.coupon.create({ data: { code, type: "PERCENT", value: 1000 } })
    const order = await placeOrder({ ...contact, method: "COD" }, null, await makeCart([{ productId: a.id, qty: 1 }, { productId: b.id, qty: 1 }], code))
    const big = await db.shipment.findFirstOrThrow({ where: { orderId: order.id, sellerId: null } })
    await moveShipment(big.id, { to: "CANCELLED" }, staff)
    const { figures } = await salesReport(from, new Date(Date.now() + 1000))
    expect(figures).toMatchObject({ net: 90000, margin: 10000 - 10000 })
  })
})

describe("prices and stock", () => {
  it("does not charge a total the customer has not seen", async () => {
    const p = await makeProduct({ price: 90000 })
    const cart = await makeCart([{ productId: p.id, qty: 1 }])
    await db.product.update({ where: { id: p.id }, data: { price: 100000 } })
    await expect(placeOrder({ ...contact, method: "COD", seen: 90000 }, null, cart)).rejects.toThrow(/total changed/)
    expect((await placeOrder({ ...contact, method: "COD", seen: 100000 }, null, cart)).total).toBe(100000)
  })

  it("never advertises an offer price that the options do not have", async () => {
    const p = await makeProduct({ price: 8000, variants: [3, 3] })
    for (const [i, v] of p.variants.entries()) await db.productVariant.update({ where: { id: v.id }, data: { price: i ? 15000 : 8000 } })
    await db.deal.create({ data: { title: "Sale", startsAt: new Date(0), endsAt: new Date(Date.now() + 86400_000), items: { create: { productId: p.id, price: 6000 } } } })
    const [card] = await cards({ id: p.id }, [], 1)
    expect(card).toMatchObject({ price: 8000, was: null, dealEndsAt: null })
  })

  it("does not count pieces that belong to no option", async () => {
    const p = await makeProduct({ stock: 5 })
    const order = await placeOrder({ ...contact, method: "COD" }, null, await makeCart([{ productId: p.id, qty: 2 }]))
    const base = { summary: "", description: "", categoryId: p.categoryId, brandId: "", compareAtPrice: null, costPrice: null, stock: null, lowStockAt: 5, minQty: 1, unit: "pc", warrantyMonths: 0, isFeatured: false, metaTitle: "", metaDescription: "", images: [], specs: [], tiers: [] }
    const options = [4, 6].map((stock, i) => ({ id: "", name: `Size ${i}`, sku: unique("size"), price: null, costPrice: null, stock }))
    await saveProduct({ ...base, id: p.id, name: p.name, slug: p.slug, sku: p.sku, price: 10000, status: "ACTIVE", variants: options }, { name: "Tester", sellerId: null })
    expect(await stockOf(p.id)).toBe(10)
    await cancelOrder(order.id, "Changed mind", staff)
    expect(await stockOf(p.id)).toBe(10)
  })

  it("links a counter sale to an account only when its number was confirmed", async () => {
    const [p, admin, buyer] = [await makeProduct(), await makeUser("ADMIN"), await makeUser()]
    const phone = `88017${String(Date.now()).slice(-8)}`
    await db.user.update({ where: { id: buyer.id }, data: { phone } })
    const sell = () => placePosOrder({ items: [{ productId: p.id, variantId: "", qty: 1 }], discount: 0, method: "CASH", name: "", phone }, admin)
    expect((await sell()).userId).toBeNull()
    await db.user.update({ where: { id: buyer.id }, data: { phoneVerifiedAt: new Date() } })
    expect((await sell()).userId).toBe(buyer.id)
  })
})
