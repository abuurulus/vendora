import type { Metadata } from "next"
import { logoutAction } from "@/app/(shop)/account-actions"
import { ActionButton, ActionForm, Dialog, Field, Submit } from "@/components/form"
import { dayTime, money, plural, showPhone } from "@/lib/format"
import { toCollect } from "@/lib/order-status"
import { requireRider } from "@/server/auth"
import { db } from "@/server/db"
import { getSettings } from "@/server/settings"
import { delivered, notDelivered } from "./actions"

export const metadata: Metadata = { title: "Deliveries", robots: { index: false } }
/** Made for a phone in one hand: big buttons, the number to call and the cash to collect. */
export default async function Rider() {
  const user = await requireRider()
  const [parcels, cash, done, { shop }] = await Promise.all([
    db.shipment.findMany({ where: { riderId: user.id, status: "SHIPPED" }, include: { order: true, items: true }, orderBy: { shippedAt: "asc" } }),
    db.riderEntry.aggregate({ where: { riderId: user.id }, _sum: { amount: true } }), db.shipment.findMany({ where: { riderId: user.id, status: "DELIVERED" }, include: { order: { select: { code: true, name: true } } }, orderBy: { deliveredAt: "desc" }, take: 10 }), getSettings(),
  ])
  return (
    <>
      <header className="bg-brand text-on-brand"><div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3"><p className="cond text-xl font-extrabold">{shop.name}</p><p className="flex gap-4"><span>{user.name}</span><ActionButton action={logoutAction} className="link text-inherit!">Sign out</ActionButton></p></div></header>
      <main className="mx-auto max-w-xl px-4 pt-6 pb-16">
        <h1>{parcels.length ? plural(parcels.length, "parcel") : "No parcels right now"}</h1>
        <p className="mt-1">You are carrying <strong className="text-ink">{money(cash._sum.amount ?? 0)}</strong> in cash for the shop.</p>
        <ul className="mt-6 space-y-5">
          {parcels.map((p) => {
            const collect = toCollect(p.order, p)
            return (
              <li key={p.id} className="border-2 border-ink">
                <div className="p-4"><p className="text-sm text-muted">{p.order.code}</p><p className="cond text-xl font-bold text-ink">{p.order.name}</p><p className="text-lg">{p.order.line1}<br />{p.order.area}, {p.order.district}</p>{p.order.note && <p className="mt-1">Note: {p.order.note}</p>}<p className="mt-2">{p.items.map((i) => `${i.qty} x ${i.name}`).join(", ")}</p>
                  <p className="mt-3 flex gap-2"><a className="btn btn-line flex-1" href={`tel:+${p.order.phone}`}>Call {showPhone(p.order.phone)}</a><a className="btn btn-line" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.order.line1}, ${p.order.area}, ${p.order.district}, Bangladesh`)}`}>Map</a></p>
                </div>
                <p className="border-y border-line bg-panel px-4 py-3 text-lg">{collect ? <>Collect <strong className="cond text-2xl text-ink">{money(collect)}</strong></> : <strong className="text-ink">Paid. Collect nothing.</strong>}</p>
                <div className="flex gap-2 p-4"><ActionButton action={delivered} input={{ id: p.id }} className="btn-primary flex-1" success="Delivered" confirm={collect ? `Did you receive ${money(collect)}?` : "Did the customer get the parcel?"}>Delivered</ActionButton>
                  <Dialog trigger="Not delivered" title="What happened?" className="btn-line"><ActionForm action={notDelivered} extra={{ id: p.id }} success="Saved" className="space-y-4"><Field name="reason" label="Reason" required placeholder="Did not answer the phone" /><Field as="select" name="next" label="What now" options={[{ value: "RETRY", label: "I will try again" }, { value: "RETURN", label: "It goes back to the shop" }]} /><Submit>Save</Submit></ActionForm></Dialog></div>
              </li>
            )
          })}
        </ul>
        {done.length > 0 && <section className="mt-10"><h2 className="mb-2 text-xl">Delivered lately</h2><ul className="divide-y divide-line border-y border-line">{done.map((p) => <li key={p.id} className="flex justify-between gap-4 py-2"><span>{p.order.name}, {p.order.code}</span><span className="text-muted">{p.deliveredAt && dayTime(p.deliveredAt)}</span></li>)}</ul></section>}
      </main>
    </>
  )
}
