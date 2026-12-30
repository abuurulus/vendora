import { takeRiderCash } from "@/app/admin/order-actions"
import { Head, List } from "@/components/admin"
import { ActionForm, Dialog, Field, Submit } from "@/components/form"
import { count, dayTime, fromMinor, money, showPhone } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Riders" }
export default async function Riders() {
  await requireStaff("orders")
  const [riders, cash, entries] = await Promise.all([
    db.user.findMany({ where: { role: "RIDER" }, include: { _count: { select: { deliveries: { where: { status: "SHIPPED" } } } } }, orderBy: { name: "asc" } }),
    db.riderEntry.groupBy({ by: ["riderId"], _sum: { amount: true } }), db.riderEntry.findMany({ include: { rider: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 40 }),
  ])
  const held = (id: string) => cash.find((c) => c.riderId === id)?._sum.amount ?? 0
  return (
    <>
      <Head title="Riders" intro="Your own delivery people and the cash they still carry. Add riders under Staff, then choose one when you send a parcel." />
      <List rows={riders} empty="No riders yet." columns={[
        { label: "Rider", cell: (r) => <strong className="text-ink">{r.name}</strong> }, { label: "Phone", cell: (r) => r.phone && showPhone(r.phone) }, { label: "On the way", num: true, cell: (r) => count(r._count.deliveries) }, { label: "Cash to hand over", num: true, cell: (r) => <strong className="text-ink">{money(held(r.id))}</strong> },
        { label: "", num: true, cell: (r) => held(r.id) > 0 && <Dialog trigger="Cash received" title={`Cash from ${r.name}`} className="btn-primary btn-sm"><ActionForm action={takeRiderCash} extra={{ riderId: r.id }} success="Recorded" className="space-y-4"><Field name="amount" label="Amount in taka" required inputMode="decimal" defaultValue={fromMinor(held(r.id))} /><Submit>Record it</Submit></ActionForm></Dialog> },
      ]} />
      <h2 className="mt-10 mb-1 text-xl">Cash movements</h2>
      <List rows={entries} empty="Nothing yet." columns={[{ label: "When", cell: (e) => dayTime(e.createdAt) }, { label: "Rider", cell: (e) => e.rider.name }, { label: "What", cell: (e) => (e.type === "COLLECTED" ? `Collected for ${e.orderCode}` : "Handed over to the shop") }, { label: "Amount", num: true, cell: (e) => money(e.amount) }]} />
    </>
  )
}
