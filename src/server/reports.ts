import { cache } from "react"
import { dayKey } from "@/lib/format"
import { paidFor } from "@/lib/pricing"
import { db } from "./db"

const DAY = 86400000
/** Midnight in Dhaka for a YYYY-MM-DD key. Bangladesh has no daylight saving, so the offset is fixed. */
export const dayStart = (key: string) => new Date(`${key}T00:00:00+06:00`)
const today = () => dayStart(dayKey(new Date()))

export const RANGES: Record<string, string> = { "1": "Today", "7": "7 days", "30": "30 days", "90": "90 days", month: "This month", last: "Last month" }

/** Turns the choice in the address into two dates. `to` is not included. */
export function readRange({ range, from, to }: { range?: string; from?: string; to?: string }): { from: Date; to: Date; label: string } {
  const valid = (k?: string) => (k && /^\d{4}-\d\d-\d\d$/.test(k) && !Number.isNaN(dayStart(k).getTime()) ? k : null)
  const [a, b] = [valid(from), valid(to)]
  if (a && b && a <= b) return { from: dayStart(a), to: new Date(dayStart(b).getTime() + DAY), label: "Chosen dates" }
  const end = new Date(today().getTime() + DAY)
  const [y, m] = dayKey(new Date()).split("-").map(Number)
  const first = (year: number, month: number) => dayStart(`${month < 1 ? year - 1 : year}-${String(month < 1 ? 12 : month).padStart(2, "0")}-01`)
  if (range === "month") return { from: first(y, m), to: end, label: RANGES.month }
  if (range === "last") return { from: first(y, m - 1), to: first(y, m), label: RANGES.last }
  const days = Number(range) in RANGES ? Number(range) : 30
  return { from: new Date(end.getTime() - days * DAY), to: end, label: RANGES[days] }
}

type Group = { key: string; label: string; orders: number; qty: number; sales: number; margin: number }

/**
 * Every figure on the reports page. Cancelled orders are left out, and refunds are taken off.
 * ponytail: groups in memory. Fine for tens of thousands of orders per period; move to SQL GROUP BY after that.
 */
export async function salesReport(from: Date, to: Date) {
  const orders = await db.order.findMany({
    where: { createdAt: { gte: from, lt: to }, status: { notIn: ["CANCELLED", "RETURNED"] } },
    select: {
      id: true, createdAt: true, channel: true, district: true, paymentMethod: true, subtotal: true, discount: true, shippingFee: true, total: true, walletUsed: true, refunded: true,
      shipments: { select: { amount: true, walletAmount: true } },
      items: { select: { productId: true, name: true, qty: true, returnedQty: true, unitPrice: true, costPrice: true, sellerId: true, commissionBps: true, seller: { select: { name: true } }, shipment: { select: { status: true } }, product: { select: { category: { select: { name: true } } } } } },
    },
  })
  const f = { orders: orders.length, items: 0, products: 0, discount: 0, delivery: 0, vat: 0, takenBack: 0, net: 0, margin: 0, noCost: 0 }
  const days = new Map<string, { sales: number; orders: number }>()
  for (let t = from.getTime(); t < to.getTime(); t += DAY) days.set(dayKey(new Date(t)), { sales: 0, orders: 0 })
  const groups = { products: new Map<string, Group>(), categories: new Map<string, Group>(), methods: new Map<string, Group>(), districts: new Map<string, Group>(), sellers: new Map<string, Group>(), channels: new Map<string, Group>() }
  const add = (map: Map<string, Group>, key: string, label: string, v: Partial<Group>) => {
    const g = map.get(key) ?? { key, label, orders: 0, qty: 0, sales: 0, margin: 0 }
    for (const k of ["orders", "qty", "sales", "margin"] as const) g[k] += v[k] ?? 0
    map.set(key, g)
  }
  const missing = new Set<string>()
  for (const o of orders) {
    const net = o.total + o.walletUsed - o.refunded
    const placed = o.shipments.reduce((n, p) => n + p.amount + p.walletAmount, 0) // what the order was worth before anything was cancelled
    const d = days.get(dayKey(o.createdAt))
    if (d) { d.sales += net; d.orders++ }
    f.products += o.subtotal; f.discount += o.discount; f.delivery += o.shippingFee; f.net += net
    f.vat += placed - (o.subtotal - o.discount + o.shippingFee); f.takenBack += placed - net
    let [qty, goods] = [0, 0]
    for (const i of o.items) {
      if (["CANCELLED", "RETURNED"].includes(i.shipment.status)) continue
      const kept = i.qty - i.returnedQty
      const sales = kept * i.unitPrice
      if (!i.sellerId && i.costPrice == null) missing.add(i.name)
      const margin = i.sellerId ? Math.round((sales * i.commissionBps) / 10000) : sales - kept * (i.costPrice ?? 0)
      qty += kept; goods += sales; f.margin += margin
      add(groups.products, i.productId ?? i.name, i.name, { orders: 1, qty: kept, sales, margin })
      const category = i.product?.category.name ?? "Deleted products"
      add(groups.categories, category, category, { qty: kept, sales, margin })
      const seller = i.seller?.name ?? "Our own stock"
      add(groups.sellers, seller, seller, { qty: kept, sales, margin })
    }
    f.items += qty
    f.margin -= goods - paidFor({ ...o, tax: 0 }, goods) // the discount on what customers kept
    add(groups.methods, o.paymentMethod, o.paymentMethod, { orders: 1, sales: net })
    add(groups.channels, o.channel, o.channel === "POS" ? "Counter" : "Website", { orders: 1, qty, sales: net })
    if (o.channel === "WEB") add(groups.districts, o.district || "Collected", o.district || "Collected", { orders: 1, sales: net })
  }
  f.noCost = missing.size
  const ranked = (map: Map<string, Group>) => [...map.values()].sort((a, b) => b.sales - a.sales)
  return {
    figures: f, days: [...days].map(([key, v]) => ({ key, ...v })), products: ranked(groups.products), categories: ranked(groups.categories),
    methods: ranked(groups.methods), districts: ranked(groups.districts), sellers: ranked(groups.sellers), channels: ranked(groups.channels),
  }
}

export const LATELY = 30
/** Pieces sold in the last 30 days, by product ID and by option ID. Cancelled and returned ones are taken off. */
export async function soldLately(productIds?: string[]): Promise<Map<string, number>> {
  const moved = await db.stockMovement.groupBy({ by: ["productId", "variantId"], where: { productId: productIds && { in: productIds }, reason: { in: ["ORDER", "POS", "CANCEL", "RETURN"] }, createdAt: { gte: new Date(Date.now() - LATELY * DAY) } }, _sum: { delta: true } })
  const sold = new Map<string, number>()
  for (const m of moved) for (const id of [m.productId, m.variantId]) if (id) sold.set(id, (sold.get(id) ?? 0) - (m._sum.delta ?? 0))
  return sold
}

/** Everything waiting for somebody. Used by the menu and the first page. */
export const adminTodo = cache(async () => {
  const [newOrders, toPack, toSend, payments, refunds, returns, inbox, questions, reviews, sellers, products, payouts, lowStock] = await Promise.all([
    db.order.count({ where: { status: "PENDING", OR: [{ paymentMethod: { in: ["COD", "WALLET"] } }, { paymentStatus: "PAID" }] } }),
    db.shipment.count({ where: { status: "CONFIRMED", sellerId: null } }),
    db.shipment.count({ where: { status: "PACKED", sellerId: null } }),
    db.payment.count({ where: { kind: "CHARGE", status: "REVIEW" } }),
    db.payment.count({ where: { kind: "REFUND", status: "REVIEW" } }),
    db.returnRequest.count({ where: { status: { in: ["REQUESTED", "APPROVED"] } } }),
    db.conversation.count({ where: { status: "OPEN" } }),
    db.question.count({ where: { answer: null, product: { sellerId: null } } }),
    db.review.count({ where: { status: "PENDING" } }),
    db.seller.count({ where: { status: "PENDING" } }),
    db.product.count({ where: { status: "REVIEW" } }),
    db.payout.count({ where: { status: "REQUESTED" } }),
    db.product.count({ where: { status: "ACTIVE", sellerId: null, stock: { lte: db.product.fields.lowStockAt } } }),
  ])
  return { newOrders, toPack, toSend, payments, refunds, returns, inbox, questions, reviews, sellers, products, payouts, lowStock }
})
