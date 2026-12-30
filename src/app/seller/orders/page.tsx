import { Filters, Head } from "@/components/admin"
import { ActionButton, ActionForm, Dialog, Field, Submit } from "@/components/form"
import { Status } from "@/components/ui"
import { STAGES, STATUS_LABEL } from "@/lib/constants"
import { dayTime, money, showPhone } from "@/lib/format"
import { isUnderWay, nextStatuses, toCollect } from "@/lib/order-status"
import { requireSeller } from "@/server/auth"
import { db } from "@/server/db"
import { moveMyParcel } from "../actions"

export const metadata = { title: "Orders" }
export default async function SellerOrders({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { seller } = await requireSeller()
  const query = await searchParams
  const [parcels, counts] = await Promise.all([
    db.shipment.findMany({ where: { sellerId: seller.id, status: query.status || "PENDING", ...(query.q ? { order: { code: { contains: query.q.toUpperCase() } } } : {}) }, include: { order: true, items: true }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.shipment.groupBy({ by: ["status"], where: { sellerId: seller.id }, _count: true }),
  ])
  return (
    <>
      <Head title="Orders" intro="Pack each parcel and hand it to a courier. When it arrives, the shop marks it as delivered and the money is added to your balance." />
      <Filters base="/seller/orders" params={query} tabs={[...STAGES, "RETURNED", "CANCELLED"].map((s) => ({ value: s === "PENDING" ? "" : s, label: STATUS_LABEL[s], count: !isUnderWay(s) ? undefined : counts.find((c) => c.status === s)?._count }))} search="Order number" />
      <ul className="max-w-4xl space-y-5 pt-2">
        {parcels.map((p) => {
          const o = p.order
          const unpaid = o.paymentMethod !== "COD" && ["UNPAID", "REVIEW"].includes(o.paymentStatus) && o.status !== "CANCELLED"
          const next = nextStatuses(p.status)
          return (
            <li key={p.id} className="border border-line">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3"><h2 className="text-lg">{o.code} <span className="font-normal text-muted">{dayTime(o.createdAt)}</span></h2><Status value={p.status} /></div>
              <div className="grid gap-5 px-5 py-4 sm:grid-cols-[1fr_16rem]">
                <ul className="space-y-1.5">{p.items.map((i) => <li key={i.id} className="flex justify-between gap-4"><span><strong className="text-ink">{i.qty} x {i.name}</strong>{i.variantName && `, ${i.variantName}`}<span className="block text-sm text-muted">{i.sku}</span></span><span className="nums">{money(i.lineTotal)}</span></li>)}</ul>
                {/* Sellers need the contact details to send a parcel, not to keep them. */}
                {isUnderWay(p.status) ? <p>{o.name}<br />{showPhone(o.phone)}<br />{o.line1}<br />{o.area}, {o.district}{o.note && <span className="mt-1 block">Note: {o.note}</span>}</p> : <p>{o.name}<br />{o.district}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-line bg-panel px-5 py-3">
                <p className="mr-auto">{isUnderWay(p.status) && <>{unpaid ? "Waiting for the customer’s payment. Do not send it yet." : toCollect(o, p) ? <>Courier collects <strong className="text-ink">{money(toCollect(o, p))}</strong>.</> : "Already paid."} </>}{[p.courier, p.trackingCode].filter(Boolean).join(", ")}</p>
                {!unpaid && next.includes("CONFIRMED") && <ActionButton action={moveMyParcel} input={{ id: p.id, to: "CONFIRMED" }} className="btn-primary btn-sm" success="Confirmed">Confirm</ActionButton>}
                {next.includes("PACKED") && <ActionButton action={moveMyParcel} input={{ id: p.id, to: "PACKED" }} className="btn-primary btn-sm" success="Packed">Mark as packed</ActionButton>}
                {next.includes("SHIPPED") && <Dialog trigger="Hand to courier" title="Hand to courier" className={p.status === "PACKED" ? "btn-primary btn-sm" : "btn-line btn-sm"}><ActionForm action={moveMyParcel} extra={{ id: p.id, to: "SHIPPED" }} success="On its way" className="space-y-4"><Field name="courier" label="Courier" required /><Field name="trackingCode" label="Tracking number" hint="The customer sees this." /><Submit>Save</Submit></ActionForm></Dialog>}
                {next.includes("CANCELLED") && <Dialog trigger="I cannot send it" title="Cancel this parcel"><ActionForm action={moveMyParcel} extra={{ id: p.id, to: "CANCELLED" }} success="Cancelled" className="space-y-4"><Field name="reason" label="Reason" required hint="The customer sees this." /><Submit className="btn-bad">Cancel the parcel</Submit></ActionForm></Dialog>}
              </div>
            </li>
          )
        })}
        {!parcels.length && <li className="border-y border-line py-8">Nothing here.</li>}
      </ul>
    </>
  )
}
