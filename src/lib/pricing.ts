/** Pure price rules, shared by the cart, checkout, POS and tests. All amounts in poisha. */

export type PricedProduct = {
  price: number
  dealPrice?: number | null
  variantPrice?: number | null
  tiers?: { minQty: number; price: number }[]
}

/**
 * Lowest price the buyer qualifies for at this quantity.
 * A variant with its own price stands alone: deals and quantity breaks are set against the product price.
 */
export function unitPrice(p: PricedProduct, qty: number): number {
  if (p.variantPrice != null) return p.variantPrice
  let best = p.price
  if (p.dealPrice != null) best = Math.min(best, p.dealPrice)
  for (const tier of p.tiers ?? []) if (qty >= tier.minQty) best = Math.min(best, tier.price)
  return best
}

/**
 * Keeps Product.price equal to the cheapest option, because cards, sorting and price filters all read that one column.
 * When options have different prices, those without a price of their own get the base price written down first.
 */
export function settleOptionPrices<V extends { price: number | null }>(base: number, options: V[]): { price: number; options: V[] } {
  if (options.every((o) => o.price == null)) return { price: base, options }
  const priced = options.map((o) => ({ ...o, price: o.price ?? base }))
  return { price: Math.min(...priced.map((o) => o.price)), options: priced }
}

export type CouponRule = {
  type: string
  value: number
  minSubtotal: number
  maxDiscount: number | null
  usageLimit: number | null
  usedCount: number
  startsAt: Date | null
  endsAt: Date | null
  isActive: boolean
}

/** Returns why a coupon cannot be used, or null when it can. */
export function couponProblem(c: CouponRule, subtotal: number, now = new Date()): string | null {
  if (!c.isActive || (c.startsAt && c.startsAt > now)) return "This code is not active."
  if (c.endsAt && c.endsAt < now) return "This code has expired."
  if (c.usageLimit != null && c.usedCount >= c.usageLimit) return "This code has been fully used."
  if (subtotal < c.minSubtotal) return `Spend ৳${Math.ceil((c.minSubtotal - subtotal) / 100)} more to use this code.`
  return null
}

export function couponDiscount(c: Pick<CouponRule, "type" | "value" | "maxDiscount">, subtotal: number): number {
  if (c.type === "FREE_SHIPPING") return 0
  const raw = c.type === "PERCENT" ? Math.round((subtotal * c.value) / 10000) : c.value
  return Math.min(raw, c.maxDiscount ?? raw, subtotal)
}

export type TotalsInput = {
  subtotal: number
  discount: number
  shippingFee: number
  tax: { enabled: boolean; rateBps: number; inclusive: boolean }
  walletBalance?: number
}

export function totals({ subtotal, discount, shippingFee, tax, walletBalance = 0 }: TotalsInput) {
  const goods = subtotal - discount
  const addedTax = tax.enabled && !tax.inclusive ? Math.round((goods * tax.rateBps) / 10000) : 0
  const beforeWallet = goods + shippingFee + addedTax
  const walletUsed = Math.min(Math.max(walletBalance, 0), beforeWallet)
  return { tax: addedTax, walletUsed, total: beforeWallet - walletUsed }
}

/** What the customer really paid for goods of this value: their share of the discount comes off, their share of the VAT goes on. */
export const paidFor = (o: { subtotal: number; discount: number; tax: number }, goods: number): number =>
  o.subtotal ? Math.round((goods * (o.subtotal - o.discount + o.tax)) / o.subtotal) : 0

/** What is still owed. Cash on delivery comes in parcel by parcel, so part of the total may already be there. */
export const stillDue = (total: number, payments: { kind: string; status: string; amount: number }[]): number =>
  Math.max(0, total - payments.reduce((sum, p) => (p.kind === "CHARGE" && p.status === "SUCCEEDED" ? sum + p.amount : sum), 0))

type OrderTotals = { channel: string; subtotal: number; discount: number; couponCode: string | null; shippingFee: number; tax: number; walletUsed: number; total: number }
/**
 * What an order adds up to, line by line, to show above its total.
 * Cancelling a parcel before it was paid lowers the total, so that difference gets a line of its own.
 */
export function orderAmounts(o: OrderTotals): [label: string, amount: number][] {
  const lines: [string, number][] = [["Products", o.subtotal], [o.couponCode ? `Discount (${o.couponCode})` : "Discount", -o.discount], ["Delivery", o.shippingFee], ["VAT", o.tax], ["Store credit", -o.walletUsed]]
  lines.push(["Cancelled", o.total - lines.reduce((sum, [, amount]) => sum + amount, 0)])
  return lines.filter(([label, amount]) => amount !== 0 || (label === "Delivery" && o.channel === "WEB"))
}

/** Splits an amount across parts by weight. The parts always add back up to the amount. */
export function splitAmount(amount: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (sum === 0) return weights.map((_, i) => (i === 0 ? amount : 0))
  let left = amount
  return weights.map((w, i) => {
    const part = i === weights.length - 1 ? left : Math.round((amount * w) / sum)
    left -= part
    return part
  })
}
