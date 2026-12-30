import Link from "next/link"
import { Photo, ProductGrid } from "@/components/product-card"
import { AddButton } from "@/components/shop"
import { dayTime, money, plural } from "@/lib/format"
import { unitPrice } from "@/lib/pricing"
import { cards, categoryDrawers, mostOrdered, onOffer, visible } from "@/server/catalog"
import { db } from "@/server/db"
import { paymentMethods } from "@/server/orders"
import { getSettings } from "@/server/settings"

const BREAKS = [1, 10, 50, 100]

export default async function Home() {
  const now = new Date()
  const [settings, drawers, zones, deals, popular, newest, bulk, banners, posts] = await Promise.all([
    getSettings(), categoryDrawers(),
    db.shippingZone.findMany({ where: { isActive: true }, orderBy: { position: "asc" } }),
    cards(onOffer(), [{ soldCount: "desc" }], 4),
    mostOrdered(8),
    cards({ stock: { gt: 0 } }, [{ createdAt: "desc" }], 4),
    db.product.findMany({ where: { AND: [visible, { tiers: { some: { minQty: { gte: 50 } } }, stock: { gte: 100 }, variants: { none: {} } }] }, orderBy: { soldCount: "desc" }, take: 7, include: { tiers: true } }),
    db.banner.findMany({ where: { isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] }, orderBy: { position: "asc" } }),
    db.post.findMany({ where: { isPublished: true, publishedAt: { lte: now } }, orderBy: { publishedAt: "desc" }, take: 3 }),
  ])
  const { shop } = settings
  const methods = paymentMethods(settings, 0, true)
  const [onArrival, before] = [methods.includes("COD"), methods.some((m) => m !== "COD")]
  const main = banners.find((b) => b.placement === "HOME_MAIN")
  const side = banners.find((b) => b.placement === "HOME_SIDE")

  return (
    <>
      <section className="wrap grid gap-x-12 gap-y-7 pt-8 lg:grid-cols-[19rem_1fr] lg:grid-rows-[auto_auto_1fr] lg:pt-10">
        <h1>{shop.tagline}</h1>
        <div className="max-lg:order-3">
          <h2 className="mb-2 text-lg">Delivery</h2>
          {zones.length > 0 && <dl className="divide-y divide-line border-y border-line">
            {zones.map((z) => (
              <div key={z.id} className="flex justify-between gap-4 py-2">
                <dt>{z.name}<span className="block text-[0.9375rem] text-muted">{z.eta}</span></dt>
                <dd className="nums text-right font-semibold text-ink">{money(z.fee)}{z.freeOver != null && <span className="block text-[0.9375rem] font-normal text-muted">free over {money(z.freeOver)}</span>}</dd>
              </div>
            ))}
          </dl>}
          <p className="mt-4">{onArrival ? `Pay when it arrives${before ? ", or when you order" : ""}. ` : before ? "Pay when you order. " : ""}{shop.hours && `Open ${shop.hours}.`}</p>
        </div>
        {side && (
          <Link href={side.href} className="flex flex-col bg-brand p-5 text-on-brand max-lg:order-4 lg:self-end">
            <span className="text-[1.375rem] leading-tight font-bold [font-stretch:82%]">{side.title}</span><span className="mt-1.5">{side.body}</span>
            {side.cta && <span className="mt-3 font-semibold underline underline-offset-3">{side.cta}</span>}
          </Link>
        )}
        {drawers.length > 0 && <ul className="cabinet grid-cols-2 max-lg:order-2 sm:grid-cols-3 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          {drawers.map((d) => (
            <li key={d.slug} className="flex">
              <Link href={`/category/${d.slug}`} className="drawer grow">
                <Photo src={d.image} sizes="(min-width: 1024px) 270px, 45vw" className="aspect-[16/10] bg-transparent!" eager />
                <span className="drawer-plate mt-auto"><span className="cond block text-[1.0625rem] leading-tight font-bold">{d.name}</span><span className="nums text-[0.9375rem]">{d.count ? `${plural(d.count, "product")}, from ${money(d.from ?? 0)}` : "Nothing here yet"}</span></span>
                <span className="drawer-pull" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>}
      </section>

      {deals.length > 0 && (
        <section className="wrap mt-16">
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6"><h2>Reduced until {dayTime(deals[0].dealEndsAt!)}</h2><Link href="/deals" className="link">All offers</Link></div>
          <ProductGrid items={deals} wide />
        </section>
      )}

      {popular.length > 0 && (
        <section className="wrap mt-16">
          <h2 className="mb-6">What people order most</h2>
          <ProductGrid items={popular} wide />
        </section>
      )}

      {bulk.length > 0 && (
        <section className="mt-16 bg-panel py-12">
          <div className="wrap">
            <h2>Buying for a class or a workshop?</h2>
            <p className="mt-1 max-w-[62ch]">The price drops as the quantity goes up. Add what you need and the cart uses the right price by itself.</p>
            <div className="mt-6 overflow-x-auto">
              <table className="table min-w-[42rem] bg-white [&_td:first-child]:pl-3! [&_td:last-child]:pr-3! [&_th:first-child]:pl-3! [&_th:last-child]:pr-3!">
                <thead><tr><th scope="col">Product</th>{BREAKS.map((n) => <th key={n} scope="col" className="num">{n === 1 ? "1 piece" : `${n} or more`}</th>)}<th scope="col" className="num">In stock</th><th><span className="sr-only">Add to cart</span></th></tr></thead>
                <tbody>
                  {bulk.map((p) => (
                    <tr key={p.id}>
                      <td><Link href={`/product/${p.slug}`} className="flex items-center gap-3 font-semibold text-ink hover:underline"><Photo src={p.image} sizes="48px" className="size-11 shrink-0" />{p.name}</Link></td>
                      {BREAKS.map((n, i) => {
                        const price = unitPrice(p, n)
                        return <td key={n} className={`num align-middle! ${i > 0 && price < unitPrice(p, BREAKS[i - 1]) ? "font-bold text-ink" : ""}`}>{money(price)}</td>
                      })}
                      <td className="num align-middle!">{p.stock}</td>
                      <td className="num align-middle!"><AddButton productId={p.id} qty={Math.max(10, p.minQty)} name={p.name} label={`Add ${Math.max(10, p.minQty)}`} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4"><Link href="/bulk" className="link">All bulk prices</Link></p>
          </div>
        </section>
      )}

      {main && (
        <section className="wrap mt-16">
          <Link href={main.href} className="grid bg-panel sm:grid-cols-2">
            <Photo src={main.image} sizes="(min-width: 1024px) 600px, 90vw" className="aspect-[4/3] sm:aspect-auto sm:min-h-80" />
            <span className="flex max-w-md flex-col justify-center gap-3 p-6 sm:pl-2"><span className="cond text-[1.75rem] leading-tight font-bold">{main.title}</span><span>{main.body}</span>{main.cta && <span className="link">{main.cta}</span>}</span>
          </Link>
        </section>
      )}

      {newest.length > 0 && (
        <section className="wrap mt-16">
          <h2 className="mb-6">Just arrived</h2>
          <ProductGrid items={newest} wide />
        </section>
      )}

      {posts.length > 0 && (
        <section className="wrap mt-16">
          <h2>Before you buy</h2>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {posts.map((p) => <li key={p.id}><Link href={`/blog/${p.slug}`} className="grid gap-x-8 py-4 hover:bg-panel sm:grid-cols-2"><span className="font-semibold text-ink">{p.title}</span><span>{p.excerpt}</span></Link></li>)}
          </ul>
        </section>
      )}
    </>
  )
}
