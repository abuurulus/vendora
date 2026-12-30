import { cache } from "react"
import type { Prisma } from "@prisma/client"
import { discountPercent, parseJson } from "@/lib/format"
import { parseKit } from "@/lib/kit"
import { unitPrice } from "@/lib/pricing"
import { db } from "./db"

/** What shoppers may see. Combine with other filters through AND. */
export const visible: Prisma.ProductWhereInput = {
  status: "ACTIVE",
  category: { isActive: true },
  OR: [{ sellerId: null }, { seller: { is: { status: "ACTIVE" } } }],
}

export const liveDeal = () => {
  const now = new Date()
  return {
    where: { deal: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } } },
    orderBy: { price: "asc" as const }, take: 1,
    select: { price: true, deal: { select: { endsAt: true, title: true } } },
  }
}

/** Options with prices of their own ignore offers and bulk prices (see unitPrice), so cards must not promise either. */
const plainPrice = (variants: { price: number | null }[]) => variants.every((v) => v.price == null)
export const plainPriced = { variants: { none: { price: { not: null } } } } satisfies Prisma.ProductWhereInput
export const onOffer = (): Prisma.ProductWhereInput => ({ dealItems: { some: liveDeal().where }, ...plainPriced })

const cardSelect = () => ({
  id: true, name: true, slug: true, sku: true, summary: true, price: true, compareAtPrice: true, stock: true, lowStockAt: true,
  minQty: true, unit: true, image: true, ratingAvg: true, ratingCount: true,
  tiers: { orderBy: { minQty: "asc" as const }, select: { minQty: true, price: true } },
  dealItems: liveDeal(),
  variants: { where: { isActive: true }, select: { price: true } },
}) satisfies Prisma.ProductSelect

type CardRow = Prisma.ProductGetPayload<{ select: ReturnType<typeof cardSelect> }>

function toCard(p: CardRow) {
  const plain = plainPrice(p.variants)
  const deal = plain ? p.dealItems[0] : undefined
  const now = unitPrice({ price: p.price, dealPrice: deal?.price }, p.minQty)
  const was = deal ? Math.max(p.price, p.compareAtPrice ?? 0) : p.compareAtPrice
  const bulk = plain ? p.tiers.at(-1) : undefined
  return {
    id: p.id, name: p.name, slug: p.slug, sku: p.sku, summary: p.summary, image: p.image, unit: p.unit, minQty: p.minQty, stock: p.stock,
    lowStock: p.stock > 0 && p.stock <= p.lowStockAt, ratingAvg: p.ratingAvg, ratingCount: p.ratingCount,
    price: now, was: was && was > now ? was : null, off: discountPercent(now, was),
    dealEndsAt: deal?.deal.endsAt ?? null, bulk: bulk && bulk.price < now ? bulk : null, hasVariants: p.variants.length > 0, priceVaries: new Set(p.variants.map((v) => v.price)).size > 1,
  }
}
export type ProductCard = ReturnType<typeof toCard>

export async function cards(where: Prisma.ProductWhereInput, orderBy: Prisma.ProductOrderByWithRelationInput[], take: number): Promise<ProductCard[]> {
  return (await db.product.findMany({ where: { AND: [visible, where] }, orderBy, take, select: cardSelect() })).map(toCard)
}
/** Only what really sold, so a new shop does not claim that people order something nobody has bought. */
export const mostOrdered = (take: number) => cards({ stock: { gt: 0 }, soldCount: { gt: 0 } }, [{ soldCount: "desc" }], take)

/** The products of a parts list, in the owner's order. What is hidden or gone is left out. */
export async function kitItems(text: string) {
  const lines = parseKit(text)
  const found = await cards({ sku: { in: lines.flatMap((l) => l.sku ?? []) }, variants: { none: { isActive: true } } }, [{ id: "asc" }], 20)
  return lines.flatMap(({ sku, qty, spot }) => found.filter((p) => p.sku === sku).map((p) => ({ ...p, qty: Math.max(qty, p.minQty), spot })))
}

export const SORTS = {
  recommended: { label: "Recommended", by: [{ isFeatured: "desc" }, { soldCount: "desc" }, { id: "asc" }] },
  popular: { label: "Most popular", by: [{ soldCount: "desc" }, { id: "asc" }] },
  newest: { label: "Newest", by: [{ createdAt: "desc" }, { id: "asc" }] },
  "price-low": { label: "Price, low to high", by: [{ price: "asc" }, { id: "asc" }] },
  "price-high": { label: "Price, high to low", by: [{ price: "desc" }, { id: "asc" }] },
} satisfies Record<string, { label: string; by: Prisma.ProductOrderByWithRelationInput[] }>

export type ListingQuery = {
  q?: string; category?: string; brand?: string; sellerId?: string; min?: number; max?: number
  inStock?: boolean; deals?: boolean; bulk?: boolean; sort?: string; page?: number
}
const PER_PAGE = 24

const matches = (q: string): Prisma.ProductWhereInput[] =>
  q.trim().split(/\s+/).filter(Boolean).slice(0, 6).map((word) => ({
    OR: [
      { name: { contains: word } }, { sku: { contains: word } }, { summary: { contains: word } },
      { brand: { is: { name: { contains: word } } } }, { category: { name: { contains: word } } },
    ],
  }))

export async function listProducts(query: ListingQuery) {
  const base: Prisma.ProductWhereInput[] = [visible, ...matches(query.q ?? "")]
  if (query.category) base.push({ category: { OR: [{ slug: query.category }, { parent: { is: { slug: query.category } } }] } })
  if (query.sellerId) base.push({ sellerId: query.sellerId })
  if (query.deals) base.push(onOffer())
  if (query.bulk) base.push({ tiers: { some: {} }, ...plainPriced })

  const filters = [...base]
  if (query.brand) filters.push({ brand: { is: { slug: query.brand } } })
  if (query.min != null) filters.push({ price: { gte: query.min } })
  if (query.max != null) filters.push({ price: { lte: query.max } })
  if (query.inStock) filters.push({ stock: { gt: 0 } })

  const sort = SORTS[query.sort as keyof typeof SORTS] ?? SORTS.recommended
  const total = await db.product.count({ where: { AND: filters } })
  const pages = Math.max(1, Math.ceil(total / PER_PAGE))
  const page = Math.min(Math.max(query.page ?? 1, 1), pages)
  const [rows, brandCounts] = await Promise.all([
    db.product.findMany({ where: { AND: filters }, orderBy: sort.by, skip: (page - 1) * PER_PAGE, take: PER_PAGE, select: cardSelect() }),
    db.product.groupBy({ by: ["brandId"], where: { AND: base }, _count: true }),
  ])
  const names = await db.brand.findMany({ where: { id: { in: brandCounts.flatMap((b) => b.brandId ?? []) } } })
  const brands = names
    .map((b) => ({ slug: b.slug, name: b.name, count: brandCounts.find((c) => c.brandId === b.id)?._count ?? 0 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  return { items: rows.map(toCard), total, page, pages, brands }
}

export const getProduct = cache(async (slug: string) => {
  const p = await db.product.findFirst({
    where: { AND: [visible, { slug }] },
    include: {
      category: { include: { parent: true } }, brand: true,
      seller: { select: { id: true, name: true, slug: true, district: true, createdAt: true } },
      variants: { where: { isActive: true }, orderBy: { position: "asc" } },
      tiers: { orderBy: { minQty: "asc" } },
      dealItems: liveDeal(),
      reviews: { where: { status: "PUBLISHED" }, orderBy: { createdAt: "desc" }, take: 20, include: { user: { select: { name: true } } } },
      questions: { where: { answer: { not: null } }, orderBy: { answeredAt: "desc" }, take: 20 },
    },
  })
  if (!p) return null
  const images = [...new Set([p.image, ...parseJson<string[]>(p.images, [])].filter((i): i is string => Boolean(i)))]
  return { ...p, images, specs: parseJson<[string, string][]>(p.specs, []), deal: (plainPrice(p.variants) && p.dealItems[0]) || null }
})

/** Top-level categories with counts and the lowest price, as shown on the home page. */
export const categoryDrawers = cache(async () => {
  const [categories, stats] = await Promise.all([
    db.category.findMany({ where: { isActive: true, parentId: null }, orderBy: [{ position: "asc" }, { name: "asc" }], include: { children: { where: { isActive: true }, select: { id: true } } } }),
    db.product.groupBy({ by: ["categoryId"], where: visible, _count: true, _min: { price: true } }),
  ])
  return categories.map((c) => {
    const mine = stats.filter((s) => s.categoryId === c.id || c.children.some((k) => k.id === s.categoryId))
    return {
      name: c.name, slug: c.slug, image: c.image,
      count: mine.reduce((n, s) => n + s._count, 0),
      from: mine.length ? Math.min(...mine.map((s) => s._min.price ?? Infinity)) : null,
    }
  })
})
