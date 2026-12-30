import { describe, expect, it } from "vitest"
import { money, normalizePhone, toMinor } from "@/lib/format"
import { deriveOrderStatus } from "@/lib/order-status"
import { couponDiscount, couponProblem, settleOptionPrices, splitAmount, totals, unitPrice } from "@/lib/pricing"

const tax = { enabled: false, rateBps: 0, inclusive: true }
const coupon = { type: "PERCENT", value: 1000, minSubtotal: 0, maxDiscount: null, usageLimit: null, usedCount: 0, startsAt: null, endsAt: null, isActive: true }

describe("prices", () => {
  it("charges the best price the quantity qualifies for", () => {
    const p = { price: 10000, dealPrice: 9000, tiers: [{ minQty: 10, price: 8500 }, { minQty: 50, price: 7000 }] }
    expect([1, 9, 10, 49, 50].map((q) => unitPrice(p, q))).toEqual([9000, 9000, 8500, 8500, 7000])
  })
  it("keeps a variant's own price out of deals and quantity breaks", () => {
    expect(unitPrice({ price: 10000, variantPrice: 15000, dealPrice: 5000, tiers: [{ minQty: 2, price: 100 }] }, 10)).toBe(15000)
  })
  it("keeps the product price equal to its cheapest option", () => {
    const [same, mixed] = [[{ price: null }, { price: null }], [{ price: null }, { price: 8000 }, { price: 15000 }]]
    expect(settleOptionPrices(10000, same)).toEqual({ price: 10000, options: same })
    expect(settleOptionPrices(10000, mixed)).toEqual({ price: 8000, options: [{ price: 10000 }, { price: 8000 }, { price: 15000 }] })
  })
  it("never discounts more than the order is worth", () => {
    expect(couponDiscount({ type: "FIXED", value: 90000, maxDiscount: null }, 50000)).toBe(50000)
    expect(couponDiscount({ type: "PERCENT", value: 5000, maxDiscount: 10000 }, 50000)).toBe(10000)
  })
  it("explains why a coupon is refused", () => {
    expect(couponProblem({ ...coupon, usageLimit: 5, usedCount: 5 }, 100)).toMatch(/fully used/)
    expect(couponProblem({ ...coupon, endsAt: new Date(0) }, 100)).toMatch(/expired/)
    expect(couponProblem({ ...coupon, minSubtotal: 50000 }, 40000)).toBe("Spend ৳100 more to use this code.")
    expect(couponProblem(coupon, 100)).toBeNull()
  })
  it("adds tax only when prices do not already include it", () => {
    const input = { subtotal: 100000, discount: 10000, shippingFee: 6000 }
    expect(totals({ ...input, tax: { enabled: true, rateBps: 500, inclusive: false } })).toEqual({ tax: 4500, walletUsed: 0, total: 100500 })
    expect(totals({ ...input, tax: { enabled: true, rateBps: 500, inclusive: true } }).total).toBe(96000)
  })
  it("uses no more store credit than needed", () => {
    expect(totals({ subtotal: 5000, discount: 0, shippingFee: 0, tax, walletBalance: 90000 })).toEqual({ tax: 0, walletUsed: 5000, total: 0 })
  })
  it("splits an amount without losing a poisha", () => {
    for (const [amount, weights] of [[10001, [1, 1, 1]], [7, [3, 3, 3, 3]], [500, [0, 0]]] as const) {
      expect(splitAmount(amount, [...weights]).reduce((a, b) => a + b, 0)).toBe(amount)
    }
  })
})

describe("order status", () => {
  it("follows the slowest parcel and ignores cancelled ones", () => {
    expect(deriveOrderStatus(["DELIVERED", "PACKED"])).toBe("PACKED")
    expect(deriveOrderStatus(["DELIVERED", "CANCELLED"])).toBe("DELIVERED")
    expect(deriveOrderStatus(["CANCELLED", "CANCELLED"])).toBe("CANCELLED")
    expect(deriveOrderStatus(["CANCELLED", "RETURNED"])).toBe("RETURNED")
  })
})

describe("reading what people type", () => {
  it("accepts the ways people write phone numbers", () => {
    for (const text of ["01712345678", "+880 1712-345678", "8801712345678", "1712345678"]) expect(normalizePhone(text)).toBe("8801712345678")
    for (const text of ["0171234567", "01212345678", "hello", ""]) expect(normalizePhone(text)).toBeNull()
  })
  it("reads and prints money exactly", () => {
    expect(toMinor("1,250.50")).toBe(125050)
    expect(toMinor("0.1")).toBe(10)
    for (const text of ["", "-5", "1.234", "abc"]) expect(toMinor(text)).toBeNull()
    expect([money(12500000), money(1050), money(-500)]).toEqual(["৳1,25,000", "৳10.50", "-৳5"])
  })
})
