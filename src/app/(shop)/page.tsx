import Image from "next/image"
import Link from "next/link"
import { AddKit, Countdown, Hero, Rail } from "@/components/home"
import { Photo, Scene } from "@/components/photo"
import { ProductCard, ProductGrid } from "@/components/product-card"
import { AddButton } from "@/components/shop"
import { dayTime, money, plural } from "@/lib/format"
import { unitPrice } from "@/lib/pricing"
import { cards, categoryDrawers, kitItems, liveDeal, mostOrdered, onOffer, visible } from "@/server/catalog"
import { db } from "@/server/db"
import { paymentMethods } from "@/server/orders"
import { getSettings } from "@/server/settings"

const BREAKS = [1, 10, 50]

export default async function Home() {
  const now = new Date()
  const [settings, categories, zones, deals, popular, newest, bulk, banners, posts] = await Promise.all([
    getSettings(), categoryDrawers(),
    db.shippingZone.findMany({ where: { isActive: true }, orderBy: { position: "asc" }, take: 3 }),
    cards(onOffer(), [{ soldCount: "desc" }], 8),
    mostOrdered(8),
    cards({ stock: { gt: 0 } }, [{ createdAt: "desc" }], 8),
    db.product.findMany({ where: { AND: [visible, { tiers: { some: { minQty: { gte: 50 } } }, stock: { gte: 100 }, variants: { none: {} } }] }, orderBy: { soldCount: "desc" }, take: 5, include: { tiers: true, dealItems: liveDeal() } }),
    db.banner.findMany({ where: { isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] }, orderBy: { position: "asc" } }),
    db.post.findMany({ where: { isPublished: true, publishedAt: { lte: now } }, orderBy: { publishedAt: "desc" }, take: 3 }),
  ])
  const { shop, sellers } = settings
  const methods = paymentMethods(settings, 0, true)
  const [onArrival, before] = [methods.includes("COD"), methods.some((m) => m !== "COD")]
  const slides = banners.flatMap((b) => (b.placement === "HOME_HERO" && b.image ? [{ id: b.id, title: b.title, body: b.body, cta: b.cta, href: b.href, image: b.image, tone: b.tone, align: b.align }] : []))
  const tiles = banners.filter((b) => b.placement === "HOME_TILE").slice(0, 3)
  const kit = banners.find((b) => b.placement === "HOME_KIT" && b.image && b.imageAfter)
  const parts = kit ? await kitItems(kit.products) : []
  const buyable = parts.filter((p) => p.stock >= p.qty)
  // Offers can end at different times. Until the first one ends, all of them are true.
  const deadline = Math.min(...deals.map((p) => p.dealEndsAt!.getTime()))

  return (
    <>
      {/* A new shop has no pictures yet, so its own sentence goes on one of ours. */}
      <Hero slides={slides.length ? slides : [{ id: "first", title: shop.tagline, body: "", cta: "See all products", href: "/search", image: "/photos/parts.webp", tone: "dark", align: "left" }]} />

      <section className="wrap pt-10 lg:pt-14">
        {slides.length > 0 ? <div className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-2"><h1 className="max-w-[22ch]">{shop.tagline}</h1><Link href="/search" className="link">See all products</Link></div> : <h1 className="sr-only">{shop.tagline}</h1>}
        {categories.length > 0 && (
          <ul className="shelf">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link href={`/category/${c.slug}`} className="group block">
                  <Photo src={c.image} sizes="(min-width: 1024px) 140px, 36vw" className="aspect-square" />
                  <span className="cond mt-2.5 block text-[1.0625rem] leading-tight font-bold group-hover:underline">{c.name}</span>
                  <span className="nums text-[0.9375rem] text-muted">{c.count ? plural(c.count, "product") : "Nothing here yet"}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {(zones.length > 0 || methods.length > 0) && (
          <ul className="facts">
            {zones.map((z) => <li key={z.id}><strong>{z.name}, {z.eta}</strong><span className="nums">{money(z.fee)}{z.freeOver != null && `, free over ${money(z.freeOver)}`}</span></li>)}
            {methods.length > 0 && <li><strong>{onArrival ? "Pay when it arrives" : "Pay when you order"}</strong><span>{onArrival && before ? "Or online when you order" : onArrival ? "In cash, to the rider" : "Online, before we pack"}</span></li>}
          </ul>
        )}
      </section>

      {deals.length > 0 && (
        <section className="mt-16 bg-brand py-12 text-on-brand lg:mt-20 lg:py-14">
          <div className="wrap rail-short grid gap-8 lg:grid-cols-[16rem_1fr] lg:gap-12">
            <div>
              <h2 className="big text-current!">Reduced prices</h2>
              <p className="mt-2">Until {dayTime(new Date(deadline))}</p>
              <Countdown until={deadline} />
              <Link href="/deals" className="btn btn-primary mt-6">See all offers</Link>
            </div>
            <Rail label="Reduced products" head={<span />}>{deals.map((p) => <li key={p.id} className="bg-white p-4 text-text"><ProductCard p={p} /></li>)}</Rail>
          </div>
        </section>
      )}

      {popular.length > 0 && (
        <section className="wrap mt-16 lg:mt-20">
          <h2 className="big mb-7">What people order most</h2>
          <ProductGrid items={popular} wide />
        </section>
      )}

      {kit && parts.length > 0 && (
        <section className="kit mt-16 lg:mt-24" aria-labelledby="kit">
          <div className="kit-stage">
            <div className="kit-photos">
              <div className="kit-fit"><Image src={kit.image!} alt="" fill sizes="(min-width: 1024px) 62vw, 100vw" className="object-cover" /></div>
              <div className="kit-done">
                <div className="kit-fit">
                  <Image src={kit.imageAfter!} alt="" fill sizes="(min-width: 1024px) 62vw, 100vw" className="object-cover" />
                  {parts.map((p) => p.spot && (
                    <Link key={p.id} href={`/product/${p.slug}`} className="kit-spot" style={{ left: `${p.spot.x}%`, top: `${p.spot.y}%` }} data-flip={p.spot.x > 60 || undefined}>
                      <span className="kit-label">{p.name}<b className="nums">{money(p.price)}</b></span>
                    </Link>
                  ))}
                </div>
              </div>
              <span className="kit-edge" aria-hidden />
            </div>
            <div className="kit-list">
              <h2 id="kit" className="big">{kit.title}</h2>
              <p className="mt-2 max-w-[46ch]">{kit.body}</p>
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {parts.map((p, i) => (
                  <li key={p.id} className="kit-line" style={{ "--at": i / parts.length } as React.CSSProperties}>
                    <Photo src={p.image} sizes="44px" className="size-11 shrink-0" />
                    <Link href={`/product/${p.slug}`} className="grow font-semibold text-ink hover:underline">{p.name}{p.qty > 1 && <span className="nums font-normal">, {p.qty} pieces</span>}</Link>
                    <span className="nums">{p.stock >= p.qty ? money(p.price * p.qty) : "Sold out"}</span>
                  </li>
                ))}
              </ul>
              {buyable.length > 0 && <>
                <p className="my-3 flex items-baseline justify-between text-lg"><span>{plural(buyable.reduce((n, p) => n + p.qty, 0), "piece")}</span><strong className="cond nums text-[1.75rem] leading-none text-ink">{money(buyable.reduce((sum, p) => sum + p.price * p.qty, 0))}</strong></p>
                <AddKit bannerId={kit.id} label={buyable.length < parts.length ? "Add the parts in stock" : "Add all these parts"} />
              </>}
              {kit.cta && <Link href={kit.href} className="link mt-3 inline-block">{kit.cta}</Link>}
            </div>
          </div>
        </section>
      )}

      {tiles.length > 0 && (
        <section className="wrap mt-16 lg:mt-24">
          <div className="tiles" data-count={tiles.length}>
            {tiles.map((t) => (
              <Link key={t.id} href={t.href} className="tile">
                <Scene src={t.image} sizes="(min-width: 1024px) 760px, 100vw" />
                <div className="tile-plate"><h2>{t.title}</h2><p className="mt-1">{t.body}</p>{t.cta && <p className="mt-1.5 font-semibold text-ink underline underline-offset-3">{t.cta}</p>}</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {newest.length > 0 && (
        <section className="wrap mt-16 lg:mt-24">
          <Rail label="New products" head={<h2 className="big">Just arrived</h2>}>{newest.map((p) => <li key={p.id}><ProductCard p={p} /></li>)}</Rail>
        </section>
      )}

      {bulk.length > 0 && (
        <section className="wrap mt-16 grid items-center gap-x-12 gap-y-7 lg:mt-24 lg:grid-cols-[1fr_1.2fr]">
          <Scene src="/photos/team.webp" sizes="(min-width: 1024px) 520px, 100vw" className="aspect-[3/2] bg-white! lg:aspect-[4/5]" />
          <div>
            <h2 className="big">Buying for a class or a workshop?</h2>
            <p className="mt-3 max-w-[56ch]">The price drops as the quantity goes up, and the cart uses the right one by itself.</p>
            <div className="mt-6 overflow-x-auto">
              <table className="table min-w-[32rem]">
                <thead><tr><th scope="col">Product</th>{BREAKS.map((n) => <th key={n} scope="col" className="num">{n === 1 ? "1 piece" : `${n} or more`}</th>)}<th><span className="sr-only">Add to cart</span></th></tr></thead>
                <tbody>
                  {bulk.map((p) => (
                    <tr key={p.id}>
                      <td><Link href={`/product/${p.slug}`} className="flex items-center gap-3 font-semibold text-ink hover:underline"><Photo src={p.image} sizes="48px" className="size-12 shrink-0" />{p.name}</Link></td>
                      {BREAKS.map((n, i) => {
                        const at = (qty: number) => unitPrice({ ...p, dealPrice: p.dealItems[0]?.price }, qty)
                        return <td key={n} className={`num align-middle! ${i > 0 && at(n) < at(BREAKS[i - 1]) ? "font-bold text-ink" : ""}`}>{money(at(n))}</td>
                      })}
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

      {posts.length > 0 && (
        <section className="wrap mt-16 lg:mt-24">
          <div className="mb-7 flex items-end justify-between gap-6"><h2 className="big">Before you buy</h2><Link href="/blog" className="link">All guides</Link></div>
          <ul className="grid gap-x-6 gap-y-9 md:grid-cols-3">
            {posts.map((p) => (
              <li key={p.id}><Link href={`/blog/${p.slug}`} className="tile-plain group block"><Scene src={p.cover} sizes="(min-width: 768px) 400px, 100vw" className="aspect-[3/2]" /><span className="cond mt-3.5 block text-xl leading-tight font-bold group-hover:underline">{p.title}</span><span className="mt-1 block">{p.excerpt}</span></Link></li>
            ))}
          </ul>
        </section>
      )}

      {sellers.applicationsOpen && (
        <section className="mt-16 grid bg-panel lg:mt-24 lg:grid-cols-2">
          <Scene src="/photos/packing.webp" sizes="(min-width: 1024px) 50vw, 100vw" className="aspect-[3/2] lg:aspect-auto lg:min-h-[28rem]" />
          <div className="flex flex-col items-start justify-center px-[clamp(1rem,3vw,2rem)] py-12 lg:px-16">
            <h2 className="big max-w-[16ch]">Sell your own stock here</h2>
            <p className="mt-3 max-w-[48ch]">Open a shop page, set your prices and pack your orders. We take the payment and send you the money, minus our commission.</p>
            <Link href="/sell" className="btn btn-primary btn-lg mt-6">How selling works</Link>
          </div>
        </section>
      )}
    </>
  )
}
