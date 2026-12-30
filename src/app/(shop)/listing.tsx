import Link from "next/link"
import { ProductGrid } from "@/components/product-card"
import { SortSelect } from "@/components/shop"
import { Empty, Pages, withParams } from "@/components/ui"
import { fromMinor, plural, toMinor } from "@/lib/format"
import { listProducts, SORTS, type ListingQuery } from "@/server/catalog"

export type Search = Promise<Record<string, string | string[] | undefined>>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 100)

/** Product list with filters. Every choice lives in the address, so any view can be shared or bookmarked. */
export async function Listing({ base, fixed = {}, searchParams, empty }: { base: string; fixed?: ListingQuery; searchParams: Search; empty?: React.ReactNode }) {
  const sp = await searchParams
  const now = { q: one(sp.q), brand: one(sp.brand), min: one(sp.min), max: one(sp.max), stock: one(sp.stock), sort: one(sp.sort) }
  const result = await listProducts({
    q: now.q, brand: now.brand, sort: now.sort, inStock: now.stock === "1", min: now.min ? (toMinor(now.min) ?? undefined) : undefined, max: now.max ? (toMinor(now.max) ?? undefined) : undefined,
    page: Number(one(sp.page)) || 1, ...fixed,
  })
  const filtered = Boolean(now.brand || now.min || now.max || now.stock)
  // The key starts the boxes afresh when the address changes, for example after "Clear". The sort menu belongs to the first copy.
  const key = JSON.stringify(now)
  const filters = (id?: string) => (
    <form key={key} id={id} action={base} className="space-y-6">
      {!id && now.sort && <input type="hidden" name="sort" value={now.sort} />}
      {now.q && <input type="hidden" name="q" value={now.q} />}
      {result.brands.length > 1 && !fixed.brand && (
        <fieldset>
          <legend className="cond mb-2 text-lg font-bold">Brand</legend>
          <div className="max-h-72 space-y-0.5 overflow-y-auto">
            <label className="flex items-center gap-2.5 py-1"><input type="radio" name="brand" value="" defaultChecked={!now.brand} />Any brand</label>
            {result.brands.map((b) => <label key={b.slug} className="flex items-center gap-2.5 py-1"><input type="radio" name="brand" value={b.slug} defaultChecked={now.brand === b.slug} /><span className="grow">{b.name}</span><span className="nums text-muted">{b.count}</span></label>)}
          </div>
        </fieldset>
      )}
      <fieldset>
        <legend className="cond mb-2 text-lg font-bold">Price in taka</legend>
        <div className="flex items-center gap-2">
          <input name="min" defaultValue={fromMinor(toMinor(now.min ?? ""))} inputMode="numeric" className="input nums" placeholder="From" aria-label="Lowest price" />
          <input name="max" defaultValue={fromMinor(toMinor(now.max ?? ""))} inputMode="numeric" className="input nums" placeholder="To" aria-label="Highest price" />
        </div>
      </fieldset>
      <label className="flex items-center gap-2.5"><input type="checkbox" name="stock" value="1" defaultChecked={now.stock === "1"} />Only what is in stock</label>
      <div className="flex items-center gap-4"><button className="btn btn-primary btn-sm">Show results</button>{filtered && <Link href={withParams(base, { q: now.q, sort: now.sort }, {})} className="link">Clear</Link>}</div>
    </form>
  )
  return (
    <div className="mt-8 grid items-start gap-x-12 gap-y-6 lg:grid-cols-[15rem_1fr]">
      <details className="group border-y border-line py-3 lg:hidden"><summary className="font-semibold text-ink">Filter{filtered && " (on)"}</summary><div className="pt-4">{filters("filters")}</div></details>
      <aside aria-label="Filter products" className="sticky top-[calc(var(--bar)+1.5rem)] hidden lg:block">{filters()}</aside>
      <div>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b-2 border-ink pb-3">
          <p className="nums">{plural(result.total, "product")}{result.pages > 1 && `, page ${result.page} of ${result.pages}`}</p>
          <SortSelect key={key} form="filters" value={now.sort ?? "recommended"} options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))} />
        </div>
        <h2 className="sr-only">Products</h2>
        {result.items.length ? <ProductGrid items={result.items} /> : <Empty title="No products match">{filtered ? <p>Try a wider price range or <Link href={withParams(base, { q: now.q }, {})} className="link">clear the filters</Link>.</p> : (empty ?? <p>Check back soon, or <Link href="/contact" className="link">tell us what you are looking for</Link>.</p>)}</Empty>}
        <Pages page={result.page} pages={result.pages} href={(page) => withParams(base, now, { page: page === 1 ? null : page })} />
      </div>
    </div>
  )
}
