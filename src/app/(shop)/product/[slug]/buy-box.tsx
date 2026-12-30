"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { Heart } from "lucide-react"
import { toast } from "sonner"
import { lost } from "@/components/form"
import { Photo } from "@/components/photo"
import { QtyInput, useAddToCart } from "@/components/shop"
import { count, cx, money } from "@/lib/format"
import { unitPrice } from "@/lib/pricing"
import { toggleWishlist } from "../../actions"

type Variant = { id: string; name: string; sku: string; price: number | null; stock: number }
type Props = {
  product: { id: string; name: string; slug: string; image: string | null; sku: string; price: number; was: number | null; dealPrice: number | null; stock: number; lowStockAt: number; minQty: number; unit: string }
  variants: Variant[]; tiers: { minQty: number; price: number }[]; saved: boolean; signedIn: boolean
}

export function BuyBox({ product: p, variants, tiers, saved, signedIn }: Props) {
  const [chosen, setChosen] = useState(variants.find((v) => v.stock > 0)?.id ?? variants[0]?.id ?? "")
  const [qty, setQty] = useState(p.minQty)
  const [isSaved, setSaved] = useState(saved)
  const [saving, start] = useTransition()
  const { pending, add } = useAddToCart()
  const router = useRouter()
  const buttons = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false)
  const variant = variants.find((v) => v.id === chosen)
  const stock = variant ? variant.stock : p.stock
  const rule = { price: p.price, dealPrice: p.dealPrice, variantPrice: variant?.price, tiers }
  const price = unitPrice(rule, qty)
  const before = variant?.price != null ? null : p.dealPrice != null ? Math.max(p.price, p.was ?? 0) : p.was
  // While an offer runs, one piece can be cheaper than the price for many.
  const single = unitPrice({ ...rule, tiers: [] }, 1)
  const steps = variant?.price == null ? tiers.filter((t) => t.price < single) : []

  useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting))
    watch.observe(buttons.current!)
    return () => watch.disconnect()
  }, [])

  const save = () => {
    if (!signedIn) return router.push(`/login?next=/product/${p.slug}`)
    start(async () => {
      const result = await toggleWishlist({ productId: p.id }).catch(lost)
      if (!result.ok) return void toast.error(result.error)
      setSaved(result.data.saved)
      toast.success(result.data.saved ? "Saved to your list" : "Removed from your list")
    })
  }

  return (
    <div>
      <p className="mt-5 flex flex-wrap items-baseline gap-x-3" aria-live="polite">
        <span className="cond nums text-[2.5rem] leading-none font-extrabold">{money(price)}</span>
        {before != null && before > price && <s className="nums text-lg text-muted"><span className="sr-only">Before: </span>{money(before)}</s>}
        <span className="text-muted">per {p.unit === "pc" ? "piece" : p.unit}</span>
      </p>
      {variants.length > 0 && (
        <fieldset className="mt-6">
          <legend className="label">Option</legend>
          <div className="flex flex-wrap gap-2">
            {variants.map((v) => (
              <label key={v.id} className={cx("flex min-h-11 items-center gap-2 rounded-(--radius-control) border px-3.5 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-link", v.id === chosen ? "border-ink bg-ink text-white" : "border-edge bg-white hover:border-ink", v.stock <= 0 && v.id !== chosen && "text-muted line-through")}>
                <input type="radio" name="variant" className="sr-only" checked={v.id === chosen} onChange={() => { setChosen(v.id); setQty(p.minQty) }} />
                <span className="font-semibold">{v.name}</span>
                {v.price != null && <span className="nums">{money(v.price)}</span>}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {steps.length > 0 && (
        <table className="table mt-6 max-w-md">
          <thead><tr><th scope="col">Quantity</th><th scope="col" className="num">Price each</th><th scope="col" className="num">You save</th></tr></thead>
          <tbody>
            {[{ minQty: p.minQty, price: single }, ...steps].map((t, i, all) => {
              const active = qty >= t.minQty && (i === all.length - 1 || qty < all[i + 1].minQty)
              return (
                <tr key={t.minQty} className={active ? "bg-brand text-on-brand font-semibold" : undefined}>
                  <td className="pl-2!"><button type="button" className="nums w-full text-left underline-offset-3 hover:underline" onClick={() => setQty(Math.min(Math.max(t.minQty, p.minQty), Math.max(stock, 1)))}>{t.minQty}{i < all.length - 1 ? ` to ${all[i + 1].minQty - 1}` : " or more"}</button></td>
                  <td className="num">{money(t.price)}</td>
                  <td className="num pr-2!">{t.price < all[0].price ? `${Math.round((1 - t.price / all[0].price) * 100)}%` : ""}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <p className={cx("nums mt-6 font-semibold", stock <= 0 ? "text-bad" : stock <= p.lowStockAt ? "text-warn" : "text-good")}>
        {stock <= 0 ? "Sold out" : stock <= p.lowStockAt ? `Only ${stock} left` : `${count(stock)} in stock`}
        {p.minQty > 1 && <span className="font-normal text-muted">, sold from {p.minQty}</span>}
      </p>
      <div ref={buttons} className="mt-3 flex flex-wrap items-center gap-3">
        <QtyInput value={qty} min={p.minQty} max={stock} onChange={setQty} disabled={stock < p.minQty} />
        <button type="button" className="btn btn-buy min-w-40 grow sm:grow-0" disabled={pending || stock < p.minQty} onClick={() => add(p.id, chosen, qty)}>{pending ? "Adding" : "Add to cart"}</button>
        <button type="button" className="btn btn-primary grow sm:grow-0" disabled={pending || stock < p.minQty} onClick={() => add(p.id, chosen, qty, "/checkout")}>Buy now</button>
      </div>
      {qty > p.minQty && <p className="nums mt-2">{qty} for <strong className="text-ink">{money(price * qty)}</strong></p>}
      <button type="button" className="link mt-4 inline-flex items-center gap-2" onClick={save} disabled={saving}><Heart size={18} aria-hidden fill={isSaved ? "currentColor" : "none"} />{isSaved ? "Remove from my list" : "Save for later"}</button>
      <div className="buy-bar no-print" data-on={away && stock >= p.minQty}>
        <div className="wrap flex items-center gap-4 py-2.5">
          <Photo src={p.image} sizes="48px" className="size-12 shrink-0 max-sm:hidden" />
          <p className="min-w-0 grow leading-tight"><span className="block truncate font-semibold text-ink">{p.name}{variant && `, ${variant.name}`}</span><span className="cond nums text-xl font-extrabold">{money(price * qty)}</span>{qty > 1 && <span className="nums"> for {qty}</span>}</p>
          <button type="button" className="btn btn-buy" disabled={pending} onClick={() => add(p.id, chosen, qty)}>{pending ? "Adding" : "Add to cart"}</button>
        </div>
      </div>
    </div>
  )
}
