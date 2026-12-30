import type { Metadata } from "next"
import Link from "next/link"
import { Photo } from "@/components/photo"
import { money } from "@/lib/format"
import { unitPrice } from "@/lib/pricing"
import { liveDeal, plainPriced, visible } from "@/server/catalog"
import { db } from "@/server/db"

export const metadata: Metadata = { title: "Bulk prices", description: "Prices for larger quantities, printed on the page." }
export default async function BulkPage() {
  const found = await db.product.findMany({ where: { AND: [visible, { tiers: { some: {} }, ...plainPriced }] }, orderBy: [{ category: { position: "asc" } }, { name: "asc" }], include: { tiers: { orderBy: { minQty: "asc" } }, dealItems: liveDeal(), category: true } })
  // While an offer runs, one piece can be cheaper than the price for many.
  const products = found.map((p) => ({ ...p, one: unitPrice({ price: p.price, dealPrice: p.dealItems[0]?.price }, 1) })).map((p) => ({ ...p, tiers: p.tiers.filter((t) => t.price < p.one) })).filter((p) => p.tiers.length)
  const groups = Map.groupBy(products, (p) => p.category.name)
  return (
    <div className="wrap pt-8">
      <h1>Bulk prices</h1>
      <p className="mt-2 max-w-[62ch]">You get these prices automatically when your cart holds enough of one product. For larger quantities, or an invoice in the name of your school or company, <Link href="/contact" className="link">write to us</Link>.</p>
      {[...groups].map(([name, items]) => (
        <section key={name} className="mt-10">
          <h2 className="mb-2">{name}</h2>
          <table className="table">
            <thead><tr><th scope="col">Product</th><th scope="col" className="num">1 {items[0].unit}</th><th scope="col">Larger quantities</th></tr></thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/product/${p.slug}`} className="flex items-center gap-3 font-semibold text-ink hover:underline"><Photo src={p.image} sizes="48px" className="hidden size-11 shrink-0 sm:block" />{p.name}</Link></td>
                  <td className="num">{money(p.one)}</td>
                  <td><ul className="nums flex flex-wrap gap-x-6">{p.tiers.map((t) => <li key={t.id} className="whitespace-nowrap">{t.minQty} or more <strong className="text-ink">{money(t.price)}</strong></li>)}</ul></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  )
}
