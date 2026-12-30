import Link from "next/link"
import { adjustStockAction } from "@/app/admin/catalog-actions"
import { Filters, Head, List } from "@/components/admin"
import { StockDialog } from "@/components/stock-dialog"
import { Pages, withParams } from "@/components/ui"
import { count, dayTime, money } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { LATELY, soldLately } from "@/server/reports"
import { STOCK_REASON } from "./reasons"

export const metadata = { title: "Stock" }
const PER_PAGE = 50
export default async function Stock({ searchParams }: { searchParams: Promise<{ low?: string; q?: string; page?: string }> }) {
  await requireStaff("catalog")
  const query = await searchParams
  const page = Math.max(1, Number(query.page) || 1)
  const slice = { skip: (page - 1) * PER_PAGE, take: PER_PAGE }
  const tabs = [{ value: "", label: "All products" }, { value: "1", label: "Running out" }, { value: "moves", label: "Changes" }]
  const top = <><Head title="Stock" intro={await value()}><a href="/api/export/reorder" download className="btn btn-line btn-sm">Download buying list</a></Head><Filters base="/admin/inventory" params={query} name="low" tabs={tabs} search="Name or code" /></>

  if (query.low === "moves") {
    const where = query.q ? { product: { OR: [{ name: { contains: query.q } }, { sku: { contains: query.q } }] } } : {}
    const [rows, total] = await Promise.all([db.stockMovement.findMany({ where, include: { product: { select: { name: true } } }, orderBy: { createdAt: "desc" }, ...slice }), db.stockMovement.count({ where })])
    return <>{top}<List rows={rows} empty="Nothing here." columns={[{ label: "When", cell: (m) => <span className="whitespace-nowrap">{dayTime(m.createdAt)}</span> }, { label: "Product", cell: (m) => <><Link className="link" href={`/admin/products/${m.productId}`}>{m.product.name}</Link>{m.variantName && `, ${m.variantName}`}</> }, { label: "What", cell: (m) => STOCK_REASON[m.reason] ?? m.reason }, { label: "Change", num: true, cell: (m) => <strong className="text-ink">{m.delta > 0 ? `+${m.delta}` : m.delta}</strong> }, { label: "Left", num: true, cell: (m) => m.balance }, { label: "Details", long: true, cell: (m) => [m.reference, m.note, m.actorName].filter(Boolean).join(", ") }]} /><Pages page={page} pages={Math.ceil(total / PER_PAGE)} href={(n) => withParams("/admin/inventory", query, { page: n })} /></>
  }

  const where = { sellerId: null, status: { not: "ARCHIVED" }, ...(query.low === "1" ? { status: "ACTIVE", stock: { lte: db.product.fields.lowStockAt } } : {}), ...(query.q ? { OR: [{ name: { contains: query.q } }, { sku: { contains: query.q } }, { variants: { some: { sku: { contains: query.q } } } }] } : {}) }
  const [products, total] = await Promise.all([db.product.findMany({ where, include: { variants: { orderBy: { position: "asc" } } }, orderBy: query.low === "1" ? { stock: "asc" } : { name: "asc" }, ...slice }), db.product.count({ where })])
  const lately = await soldLately(products.map((p) => p.id))
  const sold = (id: string) => Math.max(0, lately.get(id) ?? 0)
  return (
    <>
      {top}
      <List rows={products} empty={query.low === "1" ? "Nothing is running out." : "No products match."} columns={[
        { label: "Product", cell: (p) => <><Link className="link font-semibold" href={`/admin/products/${p.id}`}>{p.name}</Link><span className="block text-sm text-muted">{p.sku}</span>{p.variants.length > 0 && <span className="block text-sm">{p.variants.map((v) => `${v.name}: ${v.stock}`).join(", ")}</span>}</> },
        { label: "In stock", num: true, cell: (p) => <strong className={p.stock <= p.lowStockAt ? "text-warn" : "text-ink"}>{count(p.stock)}</strong> }, { label: "Warn at", num: true, cell: (p) => p.lowStockAt }, { label: `Sold in ${LATELY} days`, num: true, cell: (p) => count(sold(p.id)) },
        { label: "Lasts about", num: true, cell: (p) => { const s = sold(p.id); return s ? `${count(Math.round((p.stock / s) * LATELY))} days` : "" } }, { label: "Worth buying", num: true, cell: (p) => { const n = Math.max(0, sold(p.id) + p.lowStockAt - p.stock); return n ? count(n) : "" } },
        { label: "", num: true, cell: (p) => <StockDialog action={adjustStockAction} productId={p.id} name={p.name} options={p.variants} /> },
      ]} />
      <Pages page={page} pages={Math.ceil(total / PER_PAGE)} href={(n) => withParams("/admin/inventory", query, { page: n })} />
      <p className="mt-6 text-[0.9375rem]">“Worth buying” is what sold in the last {LATELY} days plus the warning level, minus what you have.</p>
    </>
  )
}

async function value() {
  const products = await db.product.findMany({ where: { sellerId: null, status: { not: "ARCHIVED" } }, select: { stock: true, costPrice: true, variants: { select: { stock: true, costPrice: true } } } })
  const cost = products.reduce((sum, p) => sum + (p.variants.length ? p.variants : [p]).reduce((n, line) => n + line.stock * (line.costPrice ?? p.costPrice ?? 0), 0), 0)
  return `${count(products.reduce((n, p) => n + p.stock, 0))} pieces on the shelf. You paid ${money(cost)} for them.`
}
