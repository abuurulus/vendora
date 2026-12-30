"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useRef } from "react"
import { Menu as MenuIcon, X } from "lucide-react"
import { toast } from "sonner"
import { cx, money, plural } from "@/lib/format"
import { Photo } from "./photo"

/** A panel that slides in from the side. A press on the dimmed page or on any link closes it. */
function Panel({ ref, side, title, children }: { ref: React.Ref<HTMLDialogElement>; side: "left" | "right"; title: string; children: React.ReactNode }) {
  return (
    <dialog ref={ref} className={cx("panel", `panel-${side}`)} aria-label={title} onClick={(e) => { if (e.target === e.currentTarget || (e.target as Element).closest("a")) e.currentTarget.close() }}>
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b-2 border-ink py-2.5 pr-2.5 pl-5">
          <h2>{title}</h2>
          <form method="dialog"><button className="grid size-11 place-items-center" aria-label="Close"><X size={22} aria-hidden /></button></form>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Menu({ categories, links }: { categories: { name: string; slug: string; image: string | null; count: number }[]; links: { href: string; label: string }[] }) {
  const box = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" className="btn btn-primary max-md:px-3" onClick={() => box.current?.showModal()}><MenuIcon size={20} aria-hidden /><span className="max-md:sr-only">All products</span></button>
      <Panel ref={box} side="left" title="All products">
        <nav aria-label="All products" className="grow overflow-y-auto px-5 pb-8">
          <ul className="divide-y divide-line">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link href={`/category/${c.slug}`} className="group flex items-center gap-4 py-2">
                  <Photo src={c.image} sizes="56px" className="size-14 shrink-0" />
                  <span className="cond grow text-lg leading-tight font-bold group-hover:underline">{c.name}</span>
                  <span className="nums text-muted">{c.count}</span>
                </Link>
              </li>
            ))}
          </ul>
          <ul className="mt-2 border-t-2 border-ink pt-3 text-ink">{links.map((l) => <li key={l.href}><Link href={l.href} className="block py-2 font-semibold hover:underline">{l.label}</Link></li>)}</ul>
        </nav>
      </Panel>
    </>
  )
}

type Cart = {
  cart: { subtotal: number; discount: number; lines: { id: string; name: string; slug: string; image: string | null; qty: number; total: number }[] } | null
  /** The nearest delivery area with free delivery above an amount. */
  free: { zone: string; over: number } | null
}

/** Opens after something was added. It waits for the page's fresh data, so it never shows the old cart. */
export function CartDrawer({ cart, free }: Cart) {
  const box = useRef<HTMLDialogElement>(null)
  const added = useRef<HTMLElement | null>(null)
  const path = usePathname()

  useEffect(() => {
    const onAdded = (e: Event) => { added.current = (e as CustomEvent<HTMLElement | null>).detail ?? document.body }
    window.addEventListener("cart:added", onAdded)
    return () => window.removeEventListener("cart:added", onAdded)
  }, [])
  useEffect(() => {
    const pressed = added.current
    if (!pressed) return
    added.current = null
    if (path === "/cart") toast.success("Added to your cart")
    else if (!box.current?.open) {
      pressed.focus({ preventScroll: true })
      box.current?.showModal()
    }
  }, [cart, path])

  const goods = cart?.subtotal ?? 0
  const paid = goods - (cart?.discount ?? 0) // checkout compares this amount too
  return (
    <Panel ref={box} side="right" title="Added to your cart">
      <ul className="grow divide-y divide-line overflow-y-auto px-5">
        {cart?.lines.map((l) => (
          <li key={l.id} className="grid grid-cols-[4.5rem_1fr_auto] items-center gap-4 py-3.5">
            <Photo src={l.image} sizes="72px" className="aspect-square" />
            <span><Link href={`/product/${l.slug}`} className="font-semibold text-ink hover:underline">{l.name}</Link><span className="nums block text-muted">{plural(l.qty, "piece")}</span></span>
            <span className="nums font-semibold text-ink">{money(l.total)}</span>
          </li>
        ))}
      </ul>
      <div className="border-t border-line px-5 pt-4 pb-5">
        {free && (
          <div className="mb-4">
            <p className="nums">{paid >= free.over ? <strong className="text-good">Free delivery in {free.zone}</strong> : <>{money(free.over - paid)} more for free delivery in {free.zone}</>}</p>
            <div className="mt-1.5 h-2 bg-panel"><div className="h-full origin-left bg-brand transition-transform duration-700" style={{ transform: `scaleX(${Math.min(1, paid / free.over)})` }} /></div>
          </div>
        )}
        <p className="flex items-baseline justify-between text-lg"><span>Products</span><strong className="cond nums text-2xl text-ink">{money(goods)}</strong></p>
        <div className="mt-4 grid gap-2.5"><Link href="/checkout" className="btn btn-buy btn-lg">Go to checkout</Link><Link href="/cart" className="btn btn-line">See the cart</Link></div>
      </div>
    </Panel>
  )
}
