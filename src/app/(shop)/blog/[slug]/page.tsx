import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { cache } from "react"
import { Crumbs, Prose } from "@/components/ui"
import { day } from "@/lib/format"
import { db } from "@/server/db"

type Props = { params: Promise<{ slug: string }> }
const find = cache((slug: string) => db.post.findFirst({ where: { slug, isPublished: true, publishedAt: { lte: new Date() } } }))
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await find((await params).slug)
  return post ? { title: post.title, description: post.excerpt, alternates: { canonical: `/blog/${post.slug}` }, openGraph: { type: "article", images: post.cover ? [post.cover] : [] } } : {}
}
export default async function PostPage({ params }: Props) {
  const post = await find((await params).slug)
  if (!post) notFound()
  return (
    <article className="wrap pt-6">
      <Crumbs items={[{ label: "Guides", href: "/blog" }, { label: post.title }]} />
      <h1 className="mt-3 max-w-[22ch]">{post.title}</h1>
      <p className="mt-3 text-muted">{post.authorName && `${post.authorName}, `}{day(post.publishedAt)}</p>
      <Prose text={post.body} className="mt-8 text-lg" />
    </article>
  )
}
