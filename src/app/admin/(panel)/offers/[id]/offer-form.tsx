"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { deleteOffer, saveOffer } from "@/app/admin/catalog-actions"
import { findProducts } from "@/app/admin/order-actions"
import { ActionButton, ActionForm, Check, Field, Submit } from "@/components/form"
import { discountPercent, money, toMinor } from "@/lib/format"

type Item = { productId: string; name: string; normal: number; price: string }
export function OfferForm({ id, title, startsAt, endsAt, isActive, items: initial }: { id: string | null; title: string; startsAt: string; endsAt: string; isActive: boolean; items: Item[] }) {
  const [items, setItems] = useState(initial)
  const [q, setQ] = useState("")
  const [found, setFound] = useState<Item[]>([])
  const [pending, start] = useTransition()
  const look = () => start(async () => {
    const r = await findProducts({ q })
    if (!r.ok) return void toast.error(r.error)
    const fresh = r.data.filter((p, i, all) => all.findIndex((x) => x.productId === p.productId) === i && !items.some((x) => x.productId === p.productId))
    if (!fresh.length) toast.error("No other product matches.")
    setFound(fresh.map((p) => ({ productId: p.productId, name: p.name, normal: p.rule.price, price: "" })))
  })
  return (
    <ActionForm action={saveOffer} extra={{ id, items: items.map(({ productId, price }) => ({ productId, price })) }} success="Saved" goTo="/admin/offers" className="max-w-3xl space-y-5">
      <Field name="title" label="Name" required defaultValue={title} hint="Customers see this, for example “Workbench week”." />
      <div className="grid gap-5 sm:grid-cols-2"><Field name="startsAt" label="Starts" type="datetime-local" required defaultValue={startsAt} /><Field name="endsAt" label="Ends" type="datetime-local" required defaultValue={endsAt} /></div>
      <div>
        <label className="label" htmlFor="offer-search">Add products</label>
        <div className="flex gap-2"><input id="offer-search" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or code" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); look() } }} /><button type="button" className="btn btn-line" disabled={pending} onClick={look}>Search</button></div>
        {found.length > 0 && <ul className="mt-2 divide-y divide-line border border-line">{found.map((p) => <li key={p.productId} className="flex items-center justify-between gap-4 px-3 py-2"><span>{p.name}, {money(p.normal)}</span><button type="button" className="btn btn-line btn-sm" onClick={() => { setItems([...items, p]); setFound(found.filter((f) => f !== p)) }}>Add</button></li>)}</ul>}
      </div>
      {items.length > 0 && <div className="overflow-x-auto"><table className="table"><thead><tr><th>Product</th><th className="num">Normal price</th><th>Offer price in taka</th><th className="num">Off</th><th /></tr></thead><tbody>{items.map((item, i) => <tr key={item.productId}><td>{item.name}</td><td className="num">{money(item.normal)}</td><td><input className="input min-h-10 w-32" inputMode="decimal" aria-label={`Offer price of ${item.name}`} value={item.price} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} /></td><td className="num">{discountPercent(toMinor(item.price) ?? item.normal, item.normal)}%</td><td className="num"><button type="button" className="link" onClick={() => setItems(items.filter((x) => x !== item))}>Remove</button></td></tr>)}</tbody></table></div>}
      <Check name="isActive" label="Offer is on" defaultChecked={isActive} hint="It still waits for the start time." />
      <div className="flex gap-3"><Submit>Save</Submit>{id && <ActionButton action={deleteOffer} input={{ id }} goTo="/admin/offers" className="btn-bad" success="Deleted" confirm="Delete this offer?">Delete</ActionButton>}</div>
    </ActionForm>
  )
}
