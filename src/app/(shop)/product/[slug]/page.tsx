import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ActionForm, Dialog, Field, Submit } from "@/components/form"
import { ProductGrid, Rating } from "@/components/product-card"
import { Crumbs, Prose } from "@/components/ui"
import { day, money, plural } from "@/lib/format"
import { unitPrice } from "@/lib/pricing"
import { currentUser } from "@/server/auth"
import { cards, getProduct } from "@/server/catalog"
import { db } from "@/server/db"
import { env } from "@/server/env"
import { getSettings } from "@/server/settings"
import { askQuestion, writeReview } from "../../actions"
import { BuyBox } from "./buy-box"
import { Gallery } from "./gallery"

type Props = { params: Promise<{ slug: string }> }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProduct((await params).slug)
  if (!p) return {}
  return { title: p.metaTitle || p.name, description: p.metaDescription || p.summary || p.description.slice(0, 155), alternates: { canonical: `/product/${p.slug}` }, openGraph: { images: p.images.slice(0, 1) } }
}

export default async function ProductPage({ params }: Props) {
  const p = await getProduct((await params).slug)
  if (!p) notFound()
  const user = await currentUser()
  const [{ shop, returns }, zones, related, saved, bought] = await Promise.all([
    getSettings(), db.shippingZone.findMany({ where: { isActive: true }, orderBy: { position: "asc" } }),
    cards({ categoryId: p.categoryId, id: { not: p.id }, stock: { gt: 0 } }, [{ soldCount: "desc" }], 4),
    user ? db.wishlistItem.count({ where: { userId: user.id, productId: p.id } }) : 0,
    user ? db.orderItem.count({ where: { productId: p.id, order: { userId: user.id }, shipment: { status: "DELIVERED" } } }) : 0,
  ])
  const price = unitPrice({ price: p.price, dealPrice: p.deal?.price }, p.minQty)
  const jsonLd = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, sku: p.sku, description: p.description || p.summary, image: p.images.map((i) => env.appUrl + i), ...(p.brand ? { brand: { "@type": "Brand", name: p.brand.name } } : {}),
    offers: { "@type": "Offer", url: `${env.appUrl}/product/${p.slug}`, priceCurrency: "BDT", price: (price / 100).toFixed(2), availability: `https://schema.org/${p.stock > 0 ? "InStock" : "OutOfStock"}` },
    ...(p.ratingCount ? { aggregateRating: { "@type": "AggregateRating", ratingValue: p.ratingAvg.toFixed(1), reviewCount: p.ratingCount } } : {}),
  }
  return (
    <div className="wrap pt-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Crumbs items={[{ label: "Home", href: "/" }, ...(p.category.parent ? [{ label: p.category.parent.name, href: `/category/${p.category.parent.slug}` }] : []), { label: p.category.name, href: `/category/${p.category.slug}` }, { label: p.name }]} />
      <div className="mt-5 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14">
        <Gallery id={p.id} images={p.images} name={p.name} />
        <div>
          <h1>{p.name}</h1>
          <p className="mt-2 text-lg">{p.summary}</p>
          <div className="mt-2 flex flex-wrap gap-x-5 text-[0.9375rem] text-muted">
            <span>Code {p.sku}</span>
            {p.brand && <Link href={`/brand/${p.brand.slug}`} className="link">{p.brand.name}</Link>}
            {p.ratingCount > 0 && <a href="#reviews" className="hover:underline"><Rating value={p.ratingAvg} total={p.ratingCount} /></a>}
          </div>
          <BuyBox
            product={{ id: p.id, name: p.name, slug: p.slug, image: p.images[0] ?? null, sku: p.sku, price: p.price, was: p.compareAtPrice, dealPrice: p.deal?.price ?? null, stock: p.stock, lowStockAt: p.lowStockAt, minQty: p.minQty, unit: p.unit }}
            variants={p.variants.map(({ id, name, sku, price, stock }) => ({ id, name, sku, price, stock }))} tiers={p.tiers.map(({ minQty, price }) => ({ minQty, price }))} saved={saved > 0} signedIn={Boolean(user)}
          />
          <dl className="mt-8 divide-y divide-line border-y border-line [&>div]:grid [&>div]:gap-x-6 [&>div]:py-3 sm:[&>div]:grid-cols-[8rem_1fr] [&_dt]:font-semibold [&_dt]:text-ink">
            <div><dt>Delivery</dt><dd><ul>{zones.map((z) => <li key={z.id} className="nums">{z.name}: {money(z.fee)}, {z.eta}</li>)}</ul></dd></div>
            <div><dt>Sold by</dt><dd>{p.seller ? <><Link href={`/shop/${p.seller.slug}`} className="link">{p.seller.name}</Link>, {p.seller.district}</> : shop.name}</dd></div>
            <div><dt>Warranty</dt><dd>{p.warrantyMonths ? `${plural(p.warrantyMonths, "month")}, with the invoice` : "No warranty from the maker"}{returns.enabled && `. Returns within ${returns.windowDays} days.`}</dd></div>
          </dl>
        </div>
      </div>

      <div className="mt-14 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14">
        {p.description && <section><h2 className="mb-3">Good to know</h2><Prose text={p.description} /></section>}
        {p.specs.length > 0 && (
          <section><h2 className="mb-3">Specifications</h2>
            <table className="table"><tbody>{p.specs.map(([label, value]) => <tr key={label}><th scope="row" className="w-[38%] border-b-line! border-b! whitespace-normal!">{label}</th><td>{value}</td></tr>)}</tbody></table>
          </section>
        )}
      </div>

      <div className="mt-14 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14">
        <section id="questions">
          <div className="mb-3 flex items-baseline justify-between gap-4"><h2>Questions</h2>
            {user ? <Dialog trigger="Ask a question" title={`Ask about ${p.name}`}>{ask(p.id)}</Dialog> : <Link href={`/login?next=/product/${p.slug}`} className="link">Sign in to ask</Link>}
          </div>
          {p.questions.length ? <dl className="divide-y divide-line border-y border-line">{p.questions.map((q) => <div key={q.id} className="py-3"><dt className="font-semibold text-ink">{q.body}</dt><dd className="mt-1">{q.answer}</dd></div>)}</dl> : <p className="border-y border-line py-4">Nobody has asked anything yet.</p>}
        </section>
        <section id="reviews">
          <div className="mb-3 flex items-baseline justify-between gap-4"><h2>Reviews{p.ratingCount > 0 && <span className="nums font-normal"> ({p.ratingCount})</span>}</h2>
            {bought > 0 && <Dialog trigger="Write a review" title={`Review ${p.name}`}>{review(p.id)}</Dialog>}
          </div>
          {p.reviews.length ? (
            <ul className="divide-y divide-line border-y border-line">
              {p.reviews.map((r) => (
                <li key={r.id} className="py-4">
                  <p><span className="sr-only">{r.rating} out of 5</span><span aria-hidden className="tracking-widest text-ink">{"★".repeat(r.rating)}<span className="text-line">{"★".repeat(5 - r.rating)}</span></span></p>
                  <p className="mt-1">{r.body}</p>
                  <p className="mt-1 text-[0.9375rem] text-muted">{r.user.name.split(" ")[0]}, {day(r.createdAt)}, bought here</p>
                  {r.reply && <p className="mt-2 border-l-4 border-brand pl-3">{r.reply}</p>}
                </li>
              ))}
            </ul>
          ) : <p className="border-y border-line py-4">No reviews yet. Only customers who received this product can write one.</p>}
        </section>
      </div>

      {related.length > 0 && <section className="mt-16"><h2 className="mb-6">More in {p.category.name}</h2><ProductGrid items={related} wide /></section>}
    </div>
  )
}

/* The forms are rendered on the server and handed to the dialog as ready-made content. */
const ask = (productId: string) => (
  <ActionForm action={askQuestion} extra={{ productId }} success="Sent. The answer will appear on this page." resetOnSuccess className="space-y-4">
    <Field name="body" label="Your question" as="textarea" required maxLength={500} />
    <Submit busy="Sending">Send question</Submit>
  </ActionForm>
)
const review = (productId: string) => (
  <ActionForm action={writeReview} extra={{ productId }} success="Thank you. We publish reviews after a quick check." className="space-y-4">
    <Field name="rating" label="Rating" as="select" required options={[{ value: "5", label: "5, very good" }, { value: "4", label: "4, good" }, { value: "3", label: "3, all right" }, { value: "2", label: "2, poor" }, { value: "1", label: "1, very poor" }]} />
    <Field name="body" label="What should other buyers know?" as="textarea" required maxLength={1500} />
    <Submit busy="Sending">Send review</Submit>
  </ActionForm>
)
