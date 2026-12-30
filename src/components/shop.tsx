"use client"

import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useId, useRef, useState, useTransition, ViewTransition } from "react"
import { Search } from "lucide-react"
import { toast } from "sonner"
import { addToCart, setCartQty } from "@/app/(shop)/actions"
import { cx, money } from "@/lib/format"
import { lost } from "./form"

/** Runs something that fills the cart, then opens the cart panel, or goes on to the given page. */
export function useCartAction() {
  const [pending, start] = useTransition()
  const router = useRouter()
  const run = (send: () => Promise<{ ok: true } | { ok: false; error: string }>, goTo?: string) => {
    // The button is off while it works and loses the focus. The cart panel gives it back when it closes.
    const pressed = document.activeElement
    start(async () => {
      const result = await send().catch(lost)
      if (!result.ok) toast.error(result.error)
      else if (goTo) router.push(goTo)
      else window.dispatchEvent(new CustomEvent("cart:added", { detail: pressed }))
      router.refresh()
    })
  }
  return { pending, run }
}
export function useAddToCart() {
  const { pending, run } = useCartAction()
  return { pending, add: (productId: string, variantId = "", qty = 1, goTo?: string) => run(() => addToCart({ productId, variantId, qty }), goTo) }
}

/** The photo in a product list. It takes its product's name when pressed, so only that photo travels to the product page. */
export function PhotoLink({ href, id, className, children }: { href: string; id: string; className?: string; children: React.ReactNode }) {
  const [pressed, setPressed] = useState(false)
  return <Link href={href} tabIndex={-1} aria-hidden className={className} onPointerDown={() => setPressed(true)}><ViewTransition name={pressed ? `photo-${id}` : "auto"} share="morph" default="none"><span className="block">{children}</span></ViewTransition></Link>
}

export function AddButton({ productId, qty, label = "Add to cart", name }: { productId: string; qty: number; label?: string; name: string }) {
  const { pending, add } = useAddToCart()
  return <button type="button" className="btn btn-line btn-sm" disabled={pending} aria-label={`${label}: ${name}`} onClick={() => add(productId, "", qty)}>{pending ? "Adding" : label}</button>
}

export function QtyInput({ value, min, max, onChange, disabled, label = "Quantity" }: { value: number; min: number; max: number; onChange: (n: number) => void; disabled?: boolean; label?: string }) {
  const [text, setText] = useState(String(value))
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value)
    setText(String(value))
  }
  const commit = (n: number) => {
    const next = Math.min(Math.max(Number.isFinite(n) ? Math.round(n) : min, min), Math.max(max, min))
    setText(String(next))
    if (next !== value) onChange(next)
  }
  const step = "grid w-10 place-items-center text-lg font-bold text-ink hover:bg-panel disabled:text-edge"
  return (
    <div className="inline-flex h-11 overflow-hidden rounded-(--radius-control) border border-ink" role="group" aria-label={label}>
      <button type="button" className={step} disabled={disabled || value <= min} aria-label="One less" onClick={() => commit(value - 1)}>−</button>
      <input className="nums w-14 border-x border-line text-center text-ink" inputMode="numeric" value={text} disabled={disabled} aria-label={label} onChange={(e) => setText(e.target.value.replace(/\D/g, ""))} onBlur={() => commit(Number(text))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), commit(Number(text)))} />
      <button type="button" className={step} disabled={disabled || value >= max} aria-label="One more" onClick={() => commit(value + 1)}>+</button>
    </div>
  )
}

export function CartQty({ productId, variantId, qty, min, max, name }: { productId: string; variantId: string; qty: number; min: number; max: number; name: string }) {
  const [pending, start] = useTransition()
  const [refused, setRefused] = useState(0)
  const router = useRouter()
  const save = (n: number) =>
    start(async () => {
      const result = await setCartQty({ productId, variantId, qty: n }).catch(() => null)
      if (!result?.ok) {
        toast.error((result ?? lost()).error)
        setRefused((times) => times + 1) // starts the box again with the number that is really in the cart
      }
      if (result) router.refresh() // without a connection this would leave the page
    })
  return (
    <div className="flex items-center gap-4">
      <QtyInput key={refused} value={qty} min={min} max={max} onChange={save} disabled={pending} label={`Quantity of ${name}`} />
      <button type="button" className="link text-[0.9375rem]" disabled={pending} onClick={() => save(0)} aria-label={`Remove ${name}`}>Remove</button>
    </div>
  )
}

type Hit = { name: string; slug: string; image: string | null; price: number }
export function SearchBox({ initial = "" }: { initial?: string }) {
  const [text, setText] = useState(initial)
  const [hits, setHits] = useState<Hit[]>([])
  const [active, setActive] = useState(-1)
  const [open, setOpen] = useState(false)
  const router = useRouter()
  const box = useRef<HTMLFormElement>(null)
  const list = useId()

  useEffect(() => {
    const q = text.trim()
    if (q.length < 2) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      const found = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: abort.signal }).then((r) => (r.ok ? r.json() : []), () => null)
      if (found) setHits(found)
    }, 180)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [text])
  const showing = open && text.trim().length >= 2 && hits.length > 0
  const go = (href: string) => {
    setOpen(false)
    router.push(href)
  }
  return (
    <form
      ref={box} role="search" action="/search" className="relative flex w-full"
      onSubmit={(e) => { e.preventDefault(); go(showing && active >= 0 ? `/product/${hits[active].slug}` : `/search?q=${encodeURIComponent(text.trim())}`) }}
      onBlur={(e) => !box.current?.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false)
        if (!showing || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return
        e.preventDefault()
        setActive((a) => (a + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length)
      }}
    >
      <input
        name="q" type="search" className="input rounded-r-none border-ink [&::-webkit-search-cancel-button]:hidden" placeholder="Search parts, tools and labels" aria-label="Search products" autoComplete="off"
        role="combobox" aria-expanded={showing} aria-controls={list} aria-activedescendant={showing && active >= 0 ? `${list}-${active}` : undefined}
        value={text} onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true); setActive(-1) }}
      />
      <button className="btn btn-primary rounded-l-none px-4"><Search size={18} aria-hidden /><span className="sr-only sm:not-sr-only">Search</span></button>
      {showing && (
        <ul id={list} role="listbox" aria-label="Matching products" className="absolute inset-x-0 top-full z-30 mt-1 border-2 border-ink bg-white">
          {hits.map((hit, i) => (
            <li key={hit.slug} id={`${list}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); go(`/product/${hit.slug}`) }} onMouseEnter={() => setActive(i)} className={cx("flex cursor-pointer items-center gap-3 px-3 py-2", i === active && "bg-panel")}>
              <span className="photo relative size-10 shrink-0">{hit.image && <Image src={hit.image} alt="" fill sizes="40px" className="object-contain" />}</span>
              <span className="min-w-0 grow truncate text-ink">{hit.name}</span>
              <span className="nums font-semibold text-ink">{money(hit.price)}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}

/** Refreshes the page's data when the server says something changed. */
export function Live({ url, announce }: { url: string; announce?: boolean }) {
  const router = useRouter()
  useEffect(() => {
    const source = new EventSource(url)
    source.onmessage = (message) => {
      const event = JSON.parse(message.data) as { title: string; href?: string }
      if (announce) toast(event.title, event.href ? { action: { label: "Open", onClick: () => router.push(event.href!) } } : undefined)
      router.refresh()
    }
    return () => source.close()
  }, [url, announce, router])
  return null
}

export function SortSelect({ value, options, form }: { value: string; options: { value: string; label: string }[]; form: string }) {
  return (
    <label className="flex items-center gap-2 whitespace-nowrap">
      <span>Sort by</span>
      <select name="sort" form={form} defaultValue={value} className="input w-auto" onChange={(e) => e.target.form?.requestSubmit()}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  )
}

export function PrintButton({ children = "Print" }: { children?: React.ReactNode }) {
  return <button type="button" className="btn btn-primary btn-sm no-print" onClick={() => window.print()}>{children}</button>
}

export function CopyButton({ text, children }: { text: string; children: React.ReactNode }) {
  return <button type="button" className="btn btn-line btn-sm" onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Copied"), () => toast.error("Your browser blocked copying. Select the text and copy it yourself."))}>{children}</button>
}
