import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { cache } from "react"
import { Crumbs } from "@/components/ui"
import { day } from "@/lib/format"
import { db } from "@/server/db"
import { Listing, type Search } from "../../listing"

type Props = { params: Promise<{ slug: string }>; searchParams: Search }
const find = cache((slug: string) => db.seller.findFirst({ where: { slug, status: "ACTIVE" } }))
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const seller = await find((await params).slug)
  return seller ? { title: seller.name, description: seller.about.slice(0, 160), alternates: { canonical: `/shop/${seller.slug}` } } : {}
}
export default async function SellerPage({ params, searchParams }: Props) {
  const seller = await find((await params).slug)
  if (!seller) notFound()
  return (
    <div className="wrap pt-6">
      <Crumbs items={[{ label: "Home", href: "/" }, { label: seller.name }]} />
      <h1 className="mt-3">{seller.name}</h1>
      {seller.about && <p className="mt-2 max-w-[62ch]">{seller.about}</p>}
      <p className="mt-2 text-muted">Ships from {seller.district}. Selling here since {day(seller.approvedAt ?? seller.createdAt)}.</p>
      <Listing base={`/shop/${seller.slug}`} fixed={{ sellerId: seller.id }} searchParams={searchParams} />
    </div>
  )
}
