import Link from "next/link"
import { Head, List } from "@/components/admin"
import { Columns } from "@/components/chart"
import { count, day, dayKey, money, plural } from "@/lib/format"
import { requireSeller } from "@/server/auth"
import { db } from "@/server/db"
import { readRange } from "@/server/reports"
import { sellerBalance } from "@/server/sellers"

export default async function Overview() {
  const { seller } = await requireSeller()
  const { from, to } = readRange({ range: "30" })
  const [balance, fresh, toPack, questions, low, items] = await Promise.all([
    sellerBalance(seller.id), db.shipment.count({ where: { sellerId: seller.id, status: "PENDING" } }), db.shipment.count({ where: { sellerId: seller.id, status: "CONFIRMED" } }), db.question.count({ where: { answer: null, product: { sellerId: seller.id } } }),
    db.product.findMany({ where: { sellerId: seller.id, status: "ACTIVE", stock: { lte: db.product.fields.lowStockAt } }, orderBy: { stock: "asc" }, take: 10 }),
    db.orderItem.findMany({ where: { sellerId: seller.id, order: { createdAt: { gte: from, lt: to } }, shipment: { status: { notIn: ["CANCELLED", "RETURNED"] } } }, select: { qty: true, returnedQty: true, unitPrice: true, order: { select: { createdAt: true } } } }),
  ])
  const days = new Map<string, { sales: number; pieces: number }>()
  for (let t = from.getTime(); t < to.getTime(); t += 86400000) days.set(dayKey(new Date(t)), { sales: 0, pieces: 0 })
  for (const i of items) { const d = days.get(dayKey(i.order.createdAt)); if (d) { d.sales += (i.qty - i.returnedQty) * i.unitPrice; d.pieces += i.qty - i.returnedQty } }
  const total = [...days.values()].reduce((n, d) => n + d.sales, 0)
  const jobs = ([[fresh, "/seller/orders", `${plural(fresh, "new parcel")} to confirm`], [toPack, "/seller/orders?status=CONFIRMED", `${plural(toPack, "parcel")} to pack`], [questions, "/seller/questions", `${plural(questions, "question")} to answer`]] as const).filter(([n]) => n > 0)
  return (
    <>
      <Head title="Overview"><Link href="/seller/products/new" className="btn btn-primary btn-sm">Add a product</Link></Head>
      <div className="grid gap-x-10 gap-y-10 xl:grid-cols-[19rem_minmax(0,1fr)]">
        <div className="space-y-8">
          <section><h2 className="mb-2 text-xl">Waiting for you</h2><ul className="divide-y divide-line border-y border-line">{jobs.map(([, href, text]) => <li key={href}><Link href={href} className="block py-2.5 text-ink hover:underline">{text}</Link></li>)}{!jobs.length && <li className="py-3">Nothing right now.</li>}</ul></section>
          <section><h2 className="text-xl">Your balance</h2><p className="cond text-3xl font-bold text-ink">{money(balance.balance)}</p><Link href="/seller/balance" className="link">Ask for a payout</Link></section>
        </div>
        <section><h2 className="text-xl">Your sales in the last 30 days</h2><p className="cond text-3xl font-bold text-ink">{money(total)}</p><Columns title="Sales" format={money} points={[...days].map(([k, d]) => ({ label: day(`${k}T06:00:00Z`).replace(/ \d{4}$/, ""), value: d.sales, note: plural(d.pieces, "piece") }))} /></section>
      </div>
      {low.length > 0 && <section className="mt-12"><h2 className="mb-1 text-xl">Running out</h2><List rows={low} empty="" columns={[{ label: "Product", cell: (p) => <Link className="link" href={`/seller/products/${p.id}`}>{p.name}</Link> }, { label: "Left", num: true, cell: (p) => <strong className="text-warn">{count(p.stock)}</strong> }]} /></section>}
    </>
  )
}
