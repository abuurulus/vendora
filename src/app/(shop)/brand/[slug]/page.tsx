import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { cache } from "react"
import { Crumbs } from "@/components/ui"
import { db } from "@/server/db"
import { Listing, type Search } from "../../listing"

type Props = { params: Promise<{ slug: string }>; searchParams: Search }
const find = cache((slug: string) => db.brand.findFirst({ where: { slug, isActive: true } }))
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const brand = await find((await params).slug)
  return brand ? { title: brand.name, alternates: { canonical: `/brand/${brand.slug}` } } : {}
}
export default async function BrandPage({ params, searchParams }: Props) {
  const brand = await find((await params).slug)
  if (!brand) notFound()
  return (
    <div className="wrap pt-6">
      <Crumbs items={[{ label: "Home", href: "/" }, { label: brand.name }]} />
      <h1 className="mt-3">{brand.name}</h1>
      <Listing base={`/brand/${brand.slug}`} fixed={{ brand: brand.slug }} searchParams={searchParams} />
    </div>
  )
}
