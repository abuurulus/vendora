import type { NextRequest } from "next/server"
import type { Permission } from "@/lib/constants"
import { toCsv } from "@/lib/csv"
import { dayKey, fromMinor, showPhone } from "@/lib/format"
import { can, currentUser } from "@/server/auth"
import { audit } from "@/server/action"
import { db } from "@/server/db"
import { CSV_COLUMNS } from "@/server/products"
import { readRange, soldLately } from "@/server/reports"

type Range = { gte: Date; lt: Date } | undefined
const when = (d: Date) => `${dayKey(d)} ${d.toLocaleTimeString("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit" })}`
const FILES: Record<string, { needs: Permission; make: (createdAt: Range) => Promise<string> }> = {
  orders: { needs: "orders", make: async (createdAt) => toCsv(["order", "date", "channel", "status", "payment", "paid", "name", "phone", "address", "area", "district", "products", "discount", "delivery", "vat", "credit_used", "total", "refunded"],
    (await db.order.findMany({ where: { createdAt }, orderBy: { createdAt: "desc" } })).map((o) => [o.code, when(o.createdAt), o.channel, o.status, o.paymentMethod, o.paymentStatus, o.name, showPhone(o.phone), o.line1, o.area, o.district, ...[o.subtotal, o.discount, o.shippingFee, o.tax, o.walletUsed, o.total, o.refunded].map(fromMinor)])) },
  sold: { needs: "reports", make: async (createdAt) => toCsv(["order", "date", "sku", "product", "option", "seller", "quantity", "returned", "price", "cost", "total"],
    (await db.orderItem.findMany({ where: { order: { createdAt, status: { notIn: ["CANCELLED", "RETURNED"] } }, shipment: { status: { notIn: ["CANCELLED", "RETURNED"] } } }, include: { order: { select: { code: true, createdAt: true } }, seller: { select: { name: true } } }, orderBy: { order: { createdAt: "desc" } } })).map((i) => [i.order.code, when(i.order.createdAt), i.sku, i.name, i.variantName, i.seller?.name, i.qty, i.returnedQty, fromMinor(i.unitPrice), fromMinor(i.costPrice), fromMinor(i.lineTotal)])) },
  products: { needs: "catalog", make: async () => toCsv(CSV_COLUMNS, (await db.product.findMany({ include: { category: true, brand: true }, orderBy: { sku: "asc" } })).map((p) => [p.sku, p.name, p.category.slug, p.brand?.name, p.summary, fromMinor(p.price), fromMinor(p.compareAtPrice), fromMinor(p.costPrice), p.stock, p.lowStockAt, p.status === "REVIEW" ? "" : p.status.toLowerCase(), p.unit, p.warrantyMonths])) },
  customers: { needs: "customers", make: async () => toCsv(["name", "phone", "email", "tags", "since", "gets_offers", "store_credit", "orders"], (await db.user.findMany({ where: { role: { in: ["CUSTOMER", "SELLER"] } }, include: { _count: { select: { orders: true } } }, orderBy: { createdAt: "desc" } })).map((u) => [u.name, u.phone && showPhone(u.phone), u.email, u.tags, dayKey(u.createdAt), u.marketingOptIn ? "yes" : "no", fromMinor(u.walletBalance), u._count.orders])) },
  // What to buy: the last 30 days of sales plus the warning level, minus what is on the shelf. Options share the warning level.
  reorder: { needs: "catalog", make: async () => {
    const [products, sold] = await Promise.all([db.product.findMany({ where: { sellerId: null, status: "ACTIVE" }, include: { variants: { where: { isActive: true }, orderBy: { position: "asc" } } }, orderBy: { name: "asc" } }), soldLately()])
    const lines = products.flatMap((p) => (p.variants.length ? p.variants : [{ id: p.id, sku: p.sku, name: "", stock: p.stock, costPrice: p.costPrice }]).map((line) => {
      const lately = Math.max(0, sold.get(line.id) ?? 0)
      return { product: p.name, line, lately, cost: line.costPrice ?? p.costPrice, buy: lately + Math.ceil(p.lowStockAt / (p.variants.length || 1)) - line.stock }
    }))
    return toCsv(["sku", "product", "option", "in_stock", "sold_30_days", "buy", "cost_each", "cost_total"], lines.filter((l) => l.buy > 0).map((l) => [l.line.sku, l.product, l.line.name, l.line.stock, l.lately, l.buy, fromMinor(l.cost), fromMinor((l.cost ?? 0) * l.buy)]))
  } },
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ what: string }> }) {
  const { what } = await params
  const user = await currentUser()
  const file = Object.hasOwn(FILES, what) ? FILES[what] : null
  if (!file || !user || !can(user, file.needs)) return new Response("Not found", { status: 404 })
  const [from, to] = [request.nextUrl.searchParams.get("from") ?? undefined, request.nextUrl.searchParams.get("to") ?? undefined]
  const range = from && to ? readRange({ from, to }) : null
  const csv = await file.make(range ? { gte: range.from, lt: range.to } : undefined)
  await audit(user, "downloaded", what, null, range ? `${from} to ${to}` : "everything")
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${what}-${dayKey(new Date())}.csv"`, "Cache-Control": "no-store" } })
}
