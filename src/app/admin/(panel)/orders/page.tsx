import Link from "next/link"
import { moveOrders } from "@/app/admin/order-actions"
import { Filters, Head, List } from "@/components/admin"
import { ActionForm, Field, Submit } from "@/components/form"
import { Pages, Status, withParams } from "@/components/ui"
import { PAYMENT_STATUS_LABEL, STAGES, STATUS_LABEL } from "@/lib/constants"
import { count, dayTime, money, plural, showPhone } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { PrintTicked } from "./print-ticked"

export const metadata = { title: "Orders" }
const PER_PAGE = 30
export default async function Orders({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; pay?: string; page?: string }> }) {
  await requireStaff("orders")
  const query = await searchParams
  const page = Math.max(1, Number(query.page) || 1)
  const digits = (query.q ?? "").replace(/\D/g, "").replace(/^0/, "")
  const where = {
    ...(query.status ? { status: query.status } : {}), ...(query.pay ? { paymentStatus: query.pay } : {}),
    ...(query.q ? { OR: [{ code: { contains: query.q.toUpperCase() } }, { name: { contains: query.q } }, ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : [])] } : {}),
  }
  const [orders, total, byStatus] = await Promise.all([
    db.order.findMany({ where, include: { shipments: { select: { sellerId: true } }, items: { select: { qty: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER_PAGE, take: PER_PAGE }),
    db.order.count({ where }), db.order.groupBy({ by: ["status"], _count: true }),
  ])
  const open = (s: string) => (["PENDING", "CONFIRMED", "PACKED", "SHIPPED"].includes(s) ? byStatus.find((g) => g.status === s)?._count : undefined)
  return (
    <>
      <Head title="Orders" intro={`${plural(total, "order")}${query.status || query.q || query.pay ? " match" : " in total"}.`}><a href="/api/export/orders" className="btn btn-line btn-sm" download>Download as CSV</a><Link href="/admin/pos" className="btn btn-primary btn-sm">New counter sale</Link></Head>
      <Filters base="/admin/orders" params={query} tabs={[{ value: "", label: "All" }, ...[...STAGES, "CANCELLED", "RETURNED"].map((s) => ({ value: s, label: STATUS_LABEL[s], count: open(s) }))]} search="Order number, name or phone">
        <select name="pay" defaultValue={query.pay ?? ""} aria-label="Payment" className="input min-h-10 w-auto"><option value="">Any payment</option>{Object.entries(PAYMENT_STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </Filters>
      <ActionForm action={moveOrders}>
        <List rows={orders} select={(o) => o.code} empty={query.status || query.q || query.pay ? "No orders match." : "No orders yet. They appear here by themselves."} columns={[
          { label: "Order", cell: (o) => <><Link className="link font-semibold" href={`/admin/orders/${o.code}`}>{o.code}</Link><span className="block text-sm text-muted">{dayTime(o.createdAt)}</span></> },
          { label: "Customer", cell: (o) => <><span className="text-ink">{o.name}</span>{o.phone && <span className="block text-sm text-muted">{showPhone(o.phone)}</span>}</> },
          { label: "Goes to", cell: (o) => (o.channel === "POS" ? "Counter sale" : o.pickupPointId ? "Collects it" : <>{o.district}{o.shipments.length > 1 && <span className="block text-sm text-muted">{o.shipments.length} parcels</span>}</>) },
          { label: "Items", num: true, cell: (o) => count(o.items.reduce((n, i) => n + i.qty, 0)) }, { label: "Total", num: true, cell: (o) => money(o.total) },
          { label: "Payment", cell: (o) => (o.paymentMethod === "COD" && o.paymentStatus === "UNPAID" ? "Cash on delivery" : <Status value={o.paymentStatus} />) }, { label: "Status", cell: (o) => <Status value={o.status} /> },
        ]} />
        {orders.length > 0 && (
          <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line bg-white py-3">
            <span>With the ticked orders:</span>
            <Field as="select" name="to" label="Do this" hideLabel options={[{ value: "CONFIRMED", label: "Confirm" }, { value: "PACKED", label: "Mark as packed" }]} />
            <Submit className="btn-primary btn-sm">Go</Submit><PrintTicked type="label">Print labels</PrintTicked><PrintTicked type="invoice">Print invoices</PrintTicked>
          </div>
        )}
      </ActionForm>
      <Pages page={page} pages={Math.ceil(total / PER_PAGE)} href={(n) => withParams("/admin/orders", query, { page: n })} />
    </>
  )
}
