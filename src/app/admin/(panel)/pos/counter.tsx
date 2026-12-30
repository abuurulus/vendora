"use client"

import { useRef, useState, useTransition } from "react"
import { toast } from "sonner"
import { findProducts, posSale } from "@/app/admin/order-actions"
import { Photo } from "@/components/product-card"
import { QtyInput } from "@/components/shop"
import { cx, money, toMinor } from "@/lib/format"
import { unitPrice } from "@/lib/pricing"

type Found = Extract<Awaited<ReturnType<typeof findProducts>>, { ok: true }>["data"][number]
type Line = Found & { qty: number }
const METHODS = [["CASH", "Cash"], ["BKASH", "bKash"], ["CARD", "Card"], ["MANUAL", "Nagad or transfer"]] as const
const idOf = (p: Found) => p.productId + p.variantId

/** The totals here are a preview. The server prices the sale again from the database before it saves. */
export function Counter({ vatOnTop }: { vatOnTop: number }) {
  const [found, setFound] = useState<Found[] | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const [method, setMethod] = useState<string>("CASH")
  const [discount, setDiscount] = useState("")
  const [given, setGiven] = useState("")
  const [who, setWho] = useState({ phone: "", name: "" })
  const [done, setDone] = useState<{ code: string; total: number; change: number } | null>(null)
  const [pending, start] = useTransition()
  const search = useRef<HTMLInputElement>(null)

  const priceOf = (l: Line) => unitPrice(l.rule, l.qty)
  const goods = lines.reduce((n, l) => n + priceOf(l) * l.qty, 0)
  const off = Math.min(toMinor(discount || "0") ?? 0, goods)
  const total = goods - off + Math.round(((goods - off) * vatOnTop) / 10000)
  const change = Math.max(0, (toMinor(given || "0") ?? 0) - total)

  function add(p: Found) {
    const had = lines.find((l) => idOf(l) === idOf(p))?.qty ?? 0
    if (had + 1 > p.stock) return void toast.error(p.stock > 0 ? `Only ${p.stock} in stock.` : "This is sold out.")
    setLines(had ? lines.map((l) => (idOf(l) === idOf(p) ? { ...l, qty: l.qty + 1 } : l)) : [...lines, { ...p, qty: 1 }])
    setDone(null); setFound(null)
    if (search.current) { search.current.value = ""; search.current.focus() }
  }
  const look = (e: React.FormEvent) => {
    e.preventDefault()
    start(async () => {
      const r = await findProducts({ q: search.current?.value ?? "" })
      if (!r.ok) return void toast.error(r.error)
      if (r.data.length === 1) add(r.data[0])
      else setFound(r.data)
    })
  }
  const pay = () => start(async () => {
    const r = await posSale({ items: lines.map(({ productId, variantId, qty }) => ({ productId, variantId, qty })), discount, method: method as "CASH", ...who })
    if (!r.ok) return void toast.error(r.error)
    setDone({ ...r.data, change: method === "CASH" ? change : 0 }); setLines([]); setDiscount(""); setGiven(""); setWho({ phone: "", name: "" })
    search.current?.focus()
  })

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div>
        <form onSubmit={look} className="relative flex">
          <input ref={search} type="search" autoFocus autoComplete="off" placeholder="Scan a barcode, or type a name or code" aria-label="Find a product" className="input rounded-r-none" /><button className="btn btn-primary rounded-l-none" disabled={pending}>Add</button>
          {found && (
            <ul className="absolute inset-x-0 top-full z-20 max-h-96 divide-y divide-line overflow-y-auto border-2 border-ink bg-white">
              {found.map((p) => <li key={idOf(p)}><button type="button" onClick={() => add(p)} disabled={p.stock < 1} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-panel disabled:opacity-50"><Photo src={p.image} sizes="40px" className="size-10 shrink-0" /><span className="flex-1"><strong className="text-ink">{p.name}</strong>{p.variantName && `, ${p.variantName}`}<span className="block text-sm text-muted">{p.sku}, {p.stock > 0 ? `${p.stock} in stock` : "sold out"}</span></span><span className="nums font-semibold text-ink">{money(unitPrice(p.rule, 1))}</span></button></li>)}
              {!found.length && <li className="px-3 py-4">No product matches. Check the spelling, or whether it is on sale.</li>}
            </ul>
          )}
        </form>
        {done && <div className="notice notice-good mt-5"><p><strong>Sale saved.</strong> {done.code}, {money(done.total)}.{done.change > 0 && <> Give back <strong>{money(done.change)}</strong>.</>}</p><p className="mt-2 flex gap-4"><a className="link" target="_blank" href={`/admin/print?type=receipt&ids=${done.code}`}>Print receipt</a><a className="link" href={`/admin/orders/${done.code}`}>Open the order</a></p></div>}
        {lines.length ? (
          <div className="mt-5 overflow-x-auto"><table className="table"><thead><tr><th>Product</th><th className="num">Each</th><th>Quantity</th><th className="num">Total</th><th /></tr></thead><tbody>
            {lines.map((l) => <tr key={idOf(l)}><td><strong className="text-ink">{l.name}</strong><span className="block text-sm text-muted">{[l.variantName, l.sku].filter(Boolean).join(", ")}</span></td><td className="num">{money(priceOf(l))}</td><td><QtyInput value={l.qty} min={1} max={l.stock} label={`Quantity of ${l.name}`} onChange={(qty) => setLines(lines.map((x) => (x === l ? { ...x, qty } : x)))} /></td><td className="num font-semibold text-ink">{money(priceOf(l) * l.qty)}</td><td className="num"><button type="button" className="link" onClick={() => setLines(lines.filter((x) => x !== l))}>Remove</button></td></tr>)}
          </tbody></table></div>
        ) : !done && <p className="mt-5 border-y border-line py-10">Nothing added yet.</p>}
      </div>
      <div className="space-y-4 bg-panel p-5 lg:sticky lg:top-4">
        <p className="flex items-baseline justify-between"><span>To pay</span><strong className="cond text-4xl text-ink">{money(total)}</strong></p>
        <label className="block"><span className="label">Discount in taka</span><input className="input" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></label>
        <fieldset><legend className="label">Paid with</legend><div className="grid grid-cols-2 gap-2">{METHODS.map(([v, l]) => <button key={v} type="button" aria-pressed={method === v} onClick={() => setMethod(v)} className={cx("btn btn-sm", method === v ? "btn-primary" : "btn-line")}>{l}</button>)}</div></fieldset>
        {method === "CASH" && <label className="block"><span className="label">Cash received</span><input className="input" inputMode="decimal" value={given} onChange={(e) => setGiven(e.target.value)} />{change > 0 && <span className="mt-1.5 block">Give back <strong className="text-ink">{money(change)}</strong></span>}</label>}
        <label className="block"><span className="label">Customer’s mobile number <span className="font-normal text-muted">(optional)</span></span><input className="input" inputMode="tel" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} /></label>
        <label className="block"><span className="label">Name <span className="font-normal text-muted">(optional)</span></span><input className="input" value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} /></label>
        <button type="button" className="btn btn-buy w-full" disabled={pending || !lines.length} onClick={pay}>{pending ? "One moment" : "Save the sale"}</button>
      </div>
    </div>
  )
}
