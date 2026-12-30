import type { Metadata } from "next"
import Link from "next/link"
import { Photo } from "@/components/product-card"
import { Empty } from "@/components/ui"
import { day } from "@/lib/format"
import { db } from "@/server/db"

export const metadata: Metadata = { title: "Guides", description: "Short, practical guides to choosing and using parts." }
export default async function BlogPage() {
  const posts = await db.post.findMany({ where: { isPublished: true, publishedAt: { lte: new Date() } }, orderBy: { publishedAt: "desc" } })
  return (
    <div className="wrap pt-8">
      <h1>Guides</h1>
      {posts.length === 0 && <div className="mt-6"><Empty title="Nothing published yet" /></div>}
      <ul className="mt-6 divide-y divide-line border-y border-line">
        {posts.map((p) => <li key={p.id}><Link href={`/blog/${p.slug}`} className="grid grid-cols-[6rem_1fr] items-center gap-6 py-5 hover:bg-panel sm:grid-cols-[9rem_1fr]"><Photo src={p.cover} sizes="144px" className="aspect-square" /><span><span className="cond block text-2xl leading-tight font-bold">{p.title}</span><span className="mt-1 block">{p.excerpt}</span><span className="mt-1 block text-[0.9375rem] text-muted">{day(p.publishedAt)}</span></span></Link></li>)}
      </ul>
    </div>
  )
}
