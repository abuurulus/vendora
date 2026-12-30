import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { cache } from "react"
import { Crumbs } from "@/components/ui"
import { db } from "@/server/db"
import { Listing, type Search } from "../../listing"

type Props = { params: Promise<{ slug: string }>; searchParams: Search }
const find = cache((slug: string) => db.category.findFirst({ where: { slug, isActive: true }, include: { parent: true, children: { where: { isActive: true }, orderBy: { position: "asc" } } } }))

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = await find((await params).slug)
  return category ? { title: category.name, description: category.description, alternates: { canonical: `/category/${category.slug}` } } : {}
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const category = await find((await params).slug)
  if (!category) notFound()
  return (
    <div className="wrap pt-6">
      <Crumbs items={[{ label: "Home", href: "/" }, ...(category.parent ? [{ label: category.parent.name, href: `/category/${category.parent.slug}` }] : []), { label: category.name }]} />
      <h1 className="mt-3">{category.name}</h1>
      {category.description && <p className="mt-2 max-w-[62ch]">{category.description}</p>}
      {category.children.length > 0 && <ul className="mt-4 flex flex-wrap gap-2">{category.children.map((c) => <li key={c.id}><Link href={`/category/${c.slug}`} className="btn btn-line btn-sm">{c.name}</Link></li>)}</ul>}
      <Listing base={`/category/${category.slug}`} fixed={{ category: category.slug }} searchParams={searchParams} />
    </div>
  )
}
