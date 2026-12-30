import Image from "next/image"
import Link from "next/link"
import { count, cx, money } from "@/lib/format"
import type { ProductCard as Card } from "@/server/catalog"
import { AddButton } from "./shop"

export function Photo({ src, alt = "", sizes, className, eager }: { src: string | null; alt?: string; sizes: string; className?: string; eager?: boolean }) {
  return (
    <span className={cx("photo relative block", className)}>
      {src ? <Image src={src} alt={alt} fill sizes={sizes} preload={eager} className="object-contain p-[7%]" /> : <span className="absolute inset-0 grid place-items-center text-sm text-muted">No photo</span>}
    </span>
  )
}

export function Rating({ value, total }: { value: number; total: number }) {
  if (!total) return null
  return <span className="nums whitespace-nowrap"><span aria-hidden className="text-ink">★</span> <span className="sr-only">Rated </span>{value.toFixed(1)}<span className="text-muted"> ({total})</span></span>
}

export function ProductCard({ p }: { p: Card }) {
  const href = `/product/${p.slug}`
  return (
    <article className="flex min-w-0 flex-col">
      <Link href={href} tabIndex={-1} aria-hidden className="relative block">
        <Photo src={p.image} sizes="(min-width: 1024px) 280px, 46vw" className={cx("aspect-square", p.stock <= 0 && "opacity-60")} />
        {p.off > 0 && p.stock > 0 && <span className="absolute bottom-0 left-0 bg-ink px-2 py-0.5 text-[0.9375rem] font-semibold text-white">Save {p.off}%</span>}
      </Link>
      <h3 className="mt-3 text-[1.0625rem]"><Link href={href} className="hover:underline">{p.name}</Link></h3>
      <p className="mt-0.5 text-[0.9375rem] leading-snug text-muted">{p.summary}</p>
      <div className="mt-auto pt-2.5">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="cond nums text-[1.375rem] leading-tight font-bold">{p.priceVaries && <span className="text-base font-medium">from </span>}{money(p.price)}</span>
          {p.was && <s className="nums text-muted"><span className="sr-only">Before: </span>{money(p.was)}</s>}
        </p>
        {p.bulk && <p className="nums text-[0.9375rem]">{money(p.bulk.price)} each for {p.bulk.minQty} or more</p>}
        <div className="mt-2 flex min-h-9 flex-wrap items-center justify-between gap-2">
          <span className={cx("nums text-[0.9375rem]", p.stock <= 0 ? "text-bad" : p.lowStock ? "font-semibold text-warn" : "text-good")}>
            {p.stock <= 0 ? "Sold out" : p.lowStock ? `Only ${p.stock} left` : `${count(p.stock)} in stock`}
          </span>
          {p.stock > 0 && (p.hasVariants ? <Link href={href} className="btn btn-line btn-sm" aria-label={`Choose an option: ${p.name}`}>Choose</Link> : <AddButton productId={p.id} qty={p.minQty} name={p.name} label={p.minQty > 1 ? `Add ${p.minQty}` : "Add"} />)}
        </div>
      </div>
    </article>
  )
}

export function ProductGrid({ items, wide }: { items: Card[]; wide?: boolean }) {
  return <div className={cx("grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-6", wide ? "md:grid-cols-3 lg:grid-cols-4" : "md:grid-cols-3")}>{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
}
