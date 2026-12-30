import type { MetadataRoute } from "next"
import { visible } from "@/server/catalog"
import { db } from "@/server/db"
import { env } from "@/server/env"

export const dynamic = "force-dynamic"
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, categories, brands, sellers, pages, posts] = await Promise.all([
    db.product.findMany({ where: visible, select: { slug: true, updatedAt: true }, take: 40000 }), db.category.findMany({ where: { isActive: true }, select: { slug: true } }), db.brand.findMany({ where: { isActive: true }, select: { slug: true } }),
    db.seller.findMany({ where: { status: "ACTIVE" }, select: { slug: true } }), db.page.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true } }), db.post.findMany({ where: { isPublished: true, publishedAt: { lte: new Date() } }, select: { slug: true, updatedAt: true } }),
  ])
  const list = (prefix: string, rows: { slug: string; updatedAt?: Date }[]) => rows.map((r) => ({ url: `${env.appUrl}${prefix}/${r.slug}`, lastModified: r.updatedAt }))
  return [...["", "/deals", "/bulk", "/blog", "/contact", "/sell"].map((p) => ({ url: env.appUrl + p })), ...list("/category", categories), ...list("/product", products), ...list("/brand", brands), ...list("/shop", sellers), ...list("/pages", pages), ...list("/blog", posts)]
}
