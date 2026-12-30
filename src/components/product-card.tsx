import Link from "next/link"
import { count, cx, money } from "@/lib/format"
import type { ProductCard as Card } from "@/server/catalog"
import { Photo } from "./photo"
import { AddButton, PhotoLink } from "./shop"

export function Rating({ value, total }: { value: number; total: number }) {
  if (!total) return null
  return <span className="nums whitespace-nowrap"><span aria-hidden className="text-ink">★</span> <span className="sr-only">Rated </span>{value.toFixed(1)}<span className="text-muted"> ({total})</span></span>
}

export function ProductCard({ p }: { p: Card }) {
  const href = `/product/${p.slug}`
  return (
    <article className="card">
      <PhotoLink href={href} id={p.id} className="block">
        <Photo src={p.image} sizes="(min-width: 1024px) 290px, 46vw" className={cx("aspect-square", p.stock <= 0 && "opacity-60")} />
      </PhotoLink>
      {p.off > 0 && p.stock > 0 && <span className="cond nums pointer-events-none absolute top-0 left-0 bg-ink px-2 py-0.5 text-[1.0625rem] font-bold text-white">Save {p.off}%</span>}
      <h3 className="mt-3.5 text-[1.0625rem]"><Link href={href} className="hover:underline">{p.name}</Link></h3>
      <p className="mt-0.5 line-clamp-2 text-[0.9375rem] leading-snug text-muted">{p.summary}</p>
      <div className="mt-auto pt-2.5">
        <p className="nums flex flex-wrap gap-x-3 text-[0.9375rem]">
          <Rating value={p.ratingAvg} total={p.ratingCount} />
          <span className={p.stock <= 0 ? "text-bad" : p.lowStock ? "font-semibold text-warn" : "text-good"}>{p.stock <= 0 ? "Sold out" : p.lowStock ? `Only ${p.stock} left` : `${count(p.stock)} in stock`}</span>
        </p>
        <div className="mt-1 flex min-h-10 flex-wrap items-end justify-between gap-2">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="cond nums text-[1.5rem] leading-tight font-extrabold">{p.priceVaries && <span className="text-base font-medium">from </span>}{money(p.price)}</span>
            {p.was && <s className="nums text-muted"><span className="sr-only">Before: </span>{money(p.was)}</s>}
          </p>
          {p.stock > 0 && (p.hasVariants ? <Link href={href} className="btn btn-line btn-sm" aria-label={`Choose an option: ${p.name}`}>Choose</Link> : <AddButton productId={p.id} qty={p.minQty} name={p.name} label={p.minQty > 1 ? `Add ${p.minQty}` : "Add"} />)}
        </div>
        {p.bulk && <p className="nums mt-1 text-[0.9375rem] text-muted">{money(p.bulk.price)} each for {p.bulk.minQty} or more</p>}
      </div>
    </article>
  )
}

export function ProductGrid({ items, wide }: { items: Card[]; wide?: boolean }) {
  return <div className={cx("grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6", wide ? "md:grid-cols-3 lg:grid-cols-4" : "md:grid-cols-3")}>{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>
}
