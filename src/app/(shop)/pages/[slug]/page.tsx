import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { cache } from "react"
import { Prose } from "@/components/ui"
import { day } from "@/lib/format"
import { db } from "@/server/db"

type Props = { params: Promise<{ slug: string }> }
const find = cache((slug: string) => db.page.findFirst({ where: { slug, isPublished: true } }))
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await find((await params).slug)
  return page ? { title: page.title, alternates: { canonical: `/pages/${page.slug}` } } : {}
}
export default async function InfoPage({ params }: Props) {
  const page = await find((await params).slug)
  if (!page) notFound()
  return <article className="wrap pt-8"><h1>{page.title}</h1><Prose text={page.body} className="mt-6" /><p className="mt-10 text-muted">Last changed {day(page.updatedAt)}.</p></article>
}
