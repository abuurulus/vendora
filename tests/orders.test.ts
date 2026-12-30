import { beforeAll, describe, expect, it } from "vitest"
import { db } from "@/server/db"
import { cancelOrder, expireUnpaidOrders, moveShipment, orderKey, orderKeyValid, placeOrder, resolveReturn, settleCharge } from "@/server/orders"
import { startPayment } from "@/server/payments"
import { getSettings } from "@/server/settings"
import { contact, makeCart, makeProduct, makeSeller, makeUser, shopDefaults, stockOf, unique } from "./helpers"

const staff = { name: "Tester" }
const parcelsOf = (orderId: string) => db.shipment.findMany({ where: { orderId }, orderBy: { sellerId: "asc" } })
async function deliver(orderId: string) {
  for (const parcel of await parcelsOf(orderId)) for (const to of ["CONFIRMED", "SHIPPED", "DELIVERED"] as const) {
    if (to === "CONFIRMED" && parcel.status === "CONFIRMED") continue
    await moveShipment(parcel.id, { to }, staff)
  }
}

beforeAll(shopDefaults)

describe("placing an order", () => {
  it("uses database prices, takes stock and empties the cart", async () => {
    const p = await makeProduct({ price: 25000, stock: 5 })
    const cartId = await makeCart([{ productId: p.id, qty: 2 }])
    const order = await placeOrder({ ...contact, method: "COD" }, null, cartId)
    expect(order).toMatchObject({ subtotal: 50000, shippingFee: 7000, total: 57000, paymentStatus: "UNPAID", status: "PENDING" })
    expect(await stockOf(p.id)).toBe(3)
    expect(await db.cartItem.count({ where: { cartId } })).toBe(0)
    expect(await db.stockMovement.findFirst({ where: { productId: p.id } })).toMatchObject({ delta: -2, balance: 3, reference: order.code })
  })

  it("sells the last unit once when several people buy it at the same moment", async () => {
    const p = await makeProduct({ stock: 1 })
    const carts = await Promise.all(Array.from({ length: 6 }, () => makeCart([{ productId: p.id, qty: 1 }])))
    const results = await Promise.allSettled(carts.map((id) => placeOrder({ ...contact, method: "COD" }, null, id)))
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(await stockOf(p.id)).toBe(0)
  })

  it("lets a limited coupon be used only as often as allowed", async () => {
    const p = await makeProduct({ stock: 50 })
    const code = unique("ONCE").toUpperCase()
    await db.coupon.create({ data: { code, type: "FIXED", value: 1000, usageLimit: 1 } })
    const carts = await Promise.all(Array.from({ length: 4 }, () => makeCart([{ productId: p.id, qty: 1 }], code)))
    const results = await Promise.allSettled(carts.map((id) => placeOrder({ ...contact, method: "COD" }, null, id)))
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect((await db.coupon.findUniqueOrThrow({ where: { code } })).usedCount).toBe(1)
  })

  it("refuses payment methods that are switched off and districts we do not serve", async () => {
    const p = await makeProduct()
    await expect(placeOrder({ ...contact, method: "BKASH" }, null, await makeCart([{ productId: p.id, qty: 1 }]))).rejects.toThrow(/payment method/)
    await expect(placeOrder({ ...contact, district: "Sylhet", method: "COD" }, null, await makeCart([{ productId: p.id, qty: 1 }]))).rejects.toThrow(/do not deliver/)
    expect(await stockOf(p.id)).toBe(10)
  })

  it("needs an account, unless the owner allows orders without one", async () => {
    expect((await getSettings()).checkout.guestCheckout).toBe(true) // set by the test helpers
    await db.setting.deleteMany({ where: { key: "checkout" } })
    const p = await makeProduct(), cartId = await makeCart([{ productId: p.id, qty: 1 }])
    try {
      expect((await getSettings()).checkout.guestCheckout).toBe(false)
      await expect(placeOrder({ ...contact, method: "COD" }, null, cartId)).rejects.toThrow("Sign in to place an order")
      expect(await stockOf(p.id)).toBe(10)
      expect(await placeOrder({ ...contact, method: "COD" }, await makeUser(), cartId)).toMatchObject({ status: "PENDING" })
    } finally { await shopDefaults() }
  })

  it("asks for an option when the product has options, and takes that option's stock", async () => {
    const p = await makeProduct({ variants: [2, 3] })
    await expect(placeOrder({ ...contact, method: "COD" }, null, await makeCart([{ productId: p.id, qty: 1 }]))).rejects.toThrow()
    await placeOrder({ ...contact, method: "COD" }, null, await makeCart([{ productId: p.id, variantId: p.variants[1].id, qty: 3 }]))
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: p.variants[1].id } })).stock).toBe(0)
    expect(await stockOf(p.id)).toBe(2)
  })
})

describe("cancelling and expiring", () => {
  it("puts stock, coupon and store credit back exactly once", async () => {
    const user = await makeUser("CUSTOMER", 20000)
    const p = await makeProduct({ price: 50000, stock: 4 })
    const code = unique("BACK").toUpperCase()
    await db.coupon.create({ data: { code, type: "FIXED", value: 5000 } })
    const order = await placeOrder({ ...contact, method: "COD", useWallet: true }, user, await makeCart([{ productId: p.id, qty: 1 }], code))
    expect(order).toMatchObject({ walletUsed: 20000, total: 32000 })
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).walletBalance).toBe(0)
    await cancelOrder(order.id, "Changed mind", staff)
    await cancelOrder(order.id, "Again", staff)
    expect(await stockOf(p.id)).toBe(4)
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).walletBalance).toBe(20000)
    expect((await db.coupon.findUniqueOrThrow({ where: { code } })).usedCount).toBe(0)
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("CANCELLED")
  })

  it("releases the stock of unpaid online orders", async () => {
    const p = await makeProduct({ stock: 2 })
    const order = await placeOrder({ ...contact, method: "TEST" }, null, await makeCart([{ productId: p.id, qty: 2 }]))
    await db.order.update({ where: { id: order.id }, data: { expiresAt: new Date(0) } })
    await expireUnpaidOrders()
    expect(await stockOf(p.id)).toBe(2)
  })
})

describe("payments", () => {
  async function unpaid() {
    const p = await makeProduct({ price: 30000 })
    const order = await placeOrder({ ...contact, method: "TEST" }, null, await makeCart([{ productId: p.id, qty: 1 }]))
    await startPayment(order)
    return { order, payment: await db.payment.findFirstOrThrow({ where: { orderId: order.id } }) }
  }

  it("counts a payment once even when the gateway calls back many times", async () => {
    const { order, payment } = await unpaid()
    await Promise.all(Array.from({ length: 5 }, () => settleCharge(payment.id, unique("TXN"))))
    expect(await db.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ paymentStatus: "PAID", status: "CONFIRMED", expiresAt: null })
    expect(await db.orderEvent.count({ where: { orderId: order.id, message: { contains: "received" } } })).toBe(1)
  })

  it("does not ship an online order before it is paid", async () => {
    const { order } = await unpaid()
    await expect(moveShipment((await parcelsOf(order.id))[0].id, { to: "CONFIRMED" }, staff)).rejects.toThrow(/not been paid/)
  })
})

describe("sellers", () => {
  it("splits an order into parcels and pays sellers their share only on delivery", async () => {
    const seller = await makeSeller(1500)
    const [mine, theirs] = [await makeProduct({ price: 10000 }), await makeProduct({ price: 30000, sellerId: seller.id })]
    const order = await placeOrder({ ...contact, method: "COD" }, null, await makeCart([{ productId: mine.id, qty: 1 }, { productId: theirs.id, qty: 1 }]))
    const parcels = await parcelsOf(order.id)
    expect(parcels).toHaveLength(2)
    expect(parcels.reduce((n, p) => n + p.amount, 0)).toBe(order.total)
    const balance = async () => (await db.sellerEntry.aggregate({ where: { sellerId: seller.id }, _sum: { amount: true } }))._sum.amount ?? 0
    expect(await balance()).toBe(0)
    await deliver(order.id)
    expect(await balance()).toBe(25500)
    expect(await db.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({ status: "DELIVERED", paymentStatus: "PAID" })
  })

  it("takes the seller's share back when an item is refunded, and refunds only once", async () => {
    const [seller, buyer, admin] = [await makeSeller(1000), await makeUser(), await makeUser("ADMIN")]
    const p = await makeProduct({ price: 20000, sellerId: seller.id })
    const order = await placeOrder({ ...contact, method: "COD" }, buyer, await makeCart([{ productId: p.id, qty: 1 }]))
    await deliver(order.id)
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: order.id } })
    const request = await db.returnRequest.create({ data: { orderId: order.id, orderItemId: item.id, userId: buyer.id, qty: 1, reason: "Does not work" } })
    await expect(resolveReturn(request.id, { decision: "REFUNDED", amount: 999999 }, admin)).rejects.toThrow(/up to/)
    const refund = () => resolveReturn(request.id, { decision: "REFUNDED", amount: 20000, method: "WALLET", restock: true }, admin)
    expect((await Promise.allSettled([refund(), refund()])).filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect((await db.user.findUniqueOrThrow({ where: { id: buyer.id } })).walletBalance).toBe(20000)
    expect((await db.sellerEntry.aggregate({ where: { sellerId: seller.id }, _sum: { amount: true } }))._sum.amount).toBe(0)
    expect(await stockOf(p.id)).toBe(10)
  })
})

describe("guest order links", () => {
  it("only open with the right key", () => {
    expect(orderKeyValid("VD-ABC", orderKey("VD-ABC"))).toBe(true)
    expect(orderKeyValid("VD-ABD", orderKey("VD-ABC"))).toBe(false)
    expect(orderKeyValid("VD-ABC", "")).toBe(false)
    expect(orderKeyValid("VD-ABC", null)).toBe(false)
  })
})
