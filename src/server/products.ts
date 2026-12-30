import { z } from "zod"
import { parseCsv } from "@/lib/csv"
import { zFlag, zMoney, zMoneyOptional, zOptional, zText, zWhole, zWholeOptional } from "@/lib/fields"
import { slugify, toMinor } from "@/lib/format"
import { settleOptionPrices } from "@/lib/pricing"
import { db } from "./db"
import { UserError } from "./errors"
import { IMAGE } from "./fields"
import { moveStock } from "./orders"

export const productInput = z.object({
  id: z.string().nullish(), name: zText("a name", 120), slug: zOptional(80), sku: zText("a code", 40), summary: zOptional(140), description: zOptional(20000),
  categoryId: zText("a category", 40), brandId: zOptional(40), status: z.enum(["DRAFT", "REVIEW", "ACTIVE", "ARCHIVED"]),
  price: zMoney, compareAtPrice: zMoneyOptional, costPrice: zMoneyOptional, stock: zWholeOptional(), lowStockAt: zWhole(), minQty: zWhole(1, 1000), unit: zText("a unit", 12), warrantyMonths: zWhole(0, 120),
  isFeatured: zFlag, metaTitle: zOptional(70), metaDescription: zOptional(170), images: z.array(z.string().regex(IMAGE, "Upload the photo again.")).max(12, "Use up to 12 photos.").default([]),
  specs: z.array(z.object({ label: zOptional(60), value: zOptional(300) })).max(40).default([]),
  variants: z.array(z.object({ id: z.string().nullish(), name: zOptional(60), sku: zOptional(40), price: zMoneyOptional, costPrice: zMoneyOptional, stock: zWholeOptional() })).max(50).default([]),
  tiers: z.array(z.object({ minQty: zWholeOptional(2), price: zMoneyOptional })).max(10).default([]),
})
export type ProductInput = z.output<typeof productInput>
/** Who is saving. A seller may only touch their own products, and `review` sends their changes to staff first. */
export type Editor = { name: string; sellerId: string | null; review?: boolean }

const wrong = (field: string, text: string) => new UserError(text, { [field]: text })

export async function saveProduct(input: ProductInput, by: Editor): Promise<{ id: string; status: string }> {
  const { id, stock, images, specs, variants, tiers, slug, brandId, metaTitle, metaDescription, ...rest } = input
  if (rest.compareAtPrice != null && rest.compareAtPrice <= rest.price) throw wrong("compareAtPrice", "The old price must be higher than the price.")
  const options = variants.filter((v) => v.name || v.sku)
  if (options.some((v) => !v.name || !v.sku)) throw new UserError("Give every option a name and a code.")
  const steps = tiers.filter((t) => t.minQty != null || t.price != null).map((t) => ({ minQty: t.minQty ?? 0, price: t.price ?? 0 })).sort((a, b) => a.minQty - b.minQty)
  steps.forEach((t, i) => {
    const above = i ? steps[i - 1].price : rest.price
    if (!t.minQty || !t.price || t.price >= above || (i && t.minQty === steps[i - 1].minQty)) throw new UserError(`Bulk prices must go down as the quantity goes up. Check “${t.minQty || "?"} or more”.`)
  })
  const codes = [rest.sku, ...options.map((o) => o.sku)]
  if (new Set(codes.map((c) => c.toLowerCase())).size < codes.length) throw wrong("sku", "Every option needs its own code, different from the product code.")
  const settled = settleOptionPrices(rest.price, options)

  return db.$transaction(async (tx) => {
    const old = id ? await tx.product.findUnique({ where: { id }, include: { variants: true } }) : null
    if (id && (!old || (by.sellerId && old.sellerId !== by.sellerId))) throw new UserError("This product no longer exists.")
    const others = { NOT: { id: old?.id ?? "" } }
    const clash = (await tx.product.findFirst({ where: { sku: { in: codes }, ...others } })) ?? (await tx.productVariant.findFirst({ where: { sku: { in: codes }, NOT: { productId: old?.id ?? "" } } }))
    if (clash) throw wrong("sku", `The code ${clash.sku} is already used by another product.`)
    const wanted = slugify(slug || rest.name) || slugify(rest.sku) || "product"
    const taken = await tx.product.findFirst({ where: { slug: wanted, ...others } })
    const data = {
      ...rest, price: settled.price, slug: taken ? slugify(`${wanted}-${rest.sku}`) : wanted, brandId: brandId || null, metaTitle: metaTitle || null, metaDescription: metaDescription || null,
      image: images[0] ?? null, images: JSON.stringify(images), specs: JSON.stringify(specs.filter((s) => s.label && s.value).map((s) => [s.label, s.value])),
    }
    const changed = !old || (["name", "slug", "summary", "description", "images", "specs", "categoryId", "brandId", "metaTitle", "metaDescription"] as const).some((k) => old[k] !== data[k])
      || settled.options.some((o) => old.variants.find((v) => v.id === o.id)?.name !== o.name)
    if (by.review && data.status === "ACTIVE" && (old?.status !== "ACTIVE" || changed)) data.status = "REVIEW"

    const product = old ? await tx.product.update({ where: { id: old.id }, data }) : await tx.product.create({ data: { ...data, sellerId: by.sellerId } })
    const move = (delta: number, reason: string, note: string, variantId?: string) => moveStock(tx, { productId: product.id, variantId, delta, reason, note, actorName: by.name })
    const before = old?.variants ?? []
    for (const v of before.filter((v) => !settled.options.some((o) => o.id === v.id))) {
      if (v.stock) await move(-v.stock, "CORRECTION", `Option ${v.name} removed`, v.id)
      await tx.productVariant.delete({ where: { id: v.id } })
    }
    if (old && !before.length && settled.options.length && old.stock) await move(-old.stock, "CORRECTION", "Stock is now counted per option")
    for (const [position, { id: variantId, stock: start, ...v }] of settled.options.entries()) {
      if (before.some((x) => x.id === variantId)) await tx.productVariant.update({ where: { id: variantId! }, data: { ...v, position } })
      else {
        const made = await tx.productVariant.create({ data: { ...v, position, productId: product.id } })
        if (start) await move(start, "RESTOCK", "Starting stock", made.id)
      }
    }
    if (!old && !settled.options.length && stock) await move(stock, "RESTOCK", "Starting stock")
    await tx.priceTier.deleteMany({ where: { productId: product.id } })
    if (steps.length) await tx.priceTier.createMany({ data: steps.map((t) => ({ ...t, productId: product.id })) })
    return { id: product.id, status: product.status }
  })
}

export const stockInput = z.object({ productId: z.string(), variantId: zOptional(40), how: z.enum(["ADD", "REMOVE", "COUNT"]), qty: zWhole(), note: zOptional(200) })

/** Staff and sellers correct stock here. "COUNT" sets the shelf count and records only the difference. */
export async function adjustStock(input: z.output<typeof stockInput>, by: Editor): Promise<{ message: string }> {
  return db.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: input.productId }, include: { variants: true } })
    if (!product || (by.sellerId && product.sellerId !== by.sellerId)) throw new UserError("This product no longer exists.")
    const variant = product.variants.find((v) => v.id === input.variantId)
    if (product.variants.length && !variant) throw new UserError("Choose which option you counted.")
    const now = variant?.stock ?? product.stock
    const delta = input.how === "ADD" ? input.qty : input.how === "REMOVE" ? -input.qty : input.qty - now
    if (now + delta < 0) throw wrong("qty", `Only ${now} in stock.`)
    if (delta) await moveStock(tx, { productId: product.id, variantId: variant?.id, delta, reason: input.how === "ADD" ? "RESTOCK" : input.how === "REMOVE" ? "DAMAGE" : "CORRECTION", note: input.note, actorName: by.name })
    return { message: `${product.name}${variant ? `, ${variant.name}` : ""}: ${now + delta} in stock.` }
  })
}

/** Raises or lowers prices by a percentage, rounded to whole taka. Bulk prices and options move along. */
export async function changePrices(ids: string[], bps: number): Promise<number> {
  const next = (price: number) => Math.max(100, Math.round((price * (10000 + bps)) / 1000000) * 100)
  return db.$transaction(async (tx) => {
    const products = await tx.product.findMany({ where: { id: { in: ids } }, include: { variants: true, tiers: true } })
    for (const p of products) {
      const price = next(p.price)
      await tx.product.update({ where: { id: p.id }, data: { price, ...(p.compareAtPrice && p.compareAtPrice <= price ? { compareAtPrice: null } : {}) } })
      for (const v of p.variants) if (v.price != null) await tx.productVariant.update({ where: { id: v.id }, data: { price: next(v.price) } })
      for (const t of p.tiers) await tx.priceTier.update({ where: { id: t.id }, data: { price: next(t.price) } })
    }
    return products.length
  })
}

export const CSV_COLUMNS = ["sku", "name", "category", "brand", "summary", "price", "old_price", "cost", "stock", "low_stock_at", "status", "unit", "warranty_months"]

/** Updates products by their code and adds the ones it does not know. An empty cell means "leave it as it is". */
export async function importProducts(text: string, by: Editor): Promise<{ created: number; updated: number; problems: string[] }> {
  const rows = parseCsv(text)
  if (!rows.length || !("sku" in rows[0])) throw new UserError("The first line must name the columns, and one of them must be “sku”.")
  if (rows.length > 3000) throw new UserError("Import up to 3,000 products at a time.")
  const categories = await db.category.findMany()
  const result = { created: 0, updated: 0, problems: [] as string[] }
  for (const [i, r] of rows.entries()) {
    try {
      const amount = (k: string) => (r[k] ? (toMinor(r[k]) ?? fail(`“${r[k]}” is not an amount`)) : undefined)
      const whole = (k: string) => (r[k] ? (/^\d+$/.test(r[k]) ? Number(r[k]) : fail(`“${r[k]}” is not a whole number`)) : undefined)
      if (!r.sku) fail("the code is missing")
      const category = r.category ? (categories.find((c) => [c.slug, c.name.toLowerCase()].includes(r.category.toLowerCase())) ?? fail(`there is no category “${r.category}”`)) : undefined
      const status = r.status ? r.status.toUpperCase() : undefined
      if (status && !["DRAFT", "ACTIVE", "ARCHIVED"].includes(status)) fail("the status must be draft, active or archived")
      const old = await db.product.findUnique({ where: { sku: r.sku }, include: { _count: { select: { variants: true } } } })
      const price = amount("price")
      if (!old && (!r.name || !category || !price)) fail("a new product needs a name, a category and a price")
      if (old?._count.variants && price && price !== old.price) fail("it has options, so change its price on the product page")
      const stock = whole("stock")
      const brand = r.brand ? await db.brand.upsert({ where: { name: r.brand }, create: { name: r.brand, slug: slugify(r.brand) || `brand-${Date.now()}` }, update: {} }) : undefined
      const data = { name: r.name || undefined, categoryId: category?.id, brandId: brand?.id, summary: r.summary || undefined, price, compareAtPrice: amount("old_price"), costPrice: amount("cost"), lowStockAt: whole("low_stock_at"), status, unit: r.unit || undefined, warrantyMonths: whole("warranty_months") }
      await db.$transaction(async (tx) => {
        const slug = slugify(r.name || r.sku)
        const p = old ? await tx.product.update({ where: { id: old.id }, data }) : await tx.product.create({ data: { ...data, sku: r.sku, name: r.name, price: price!, categoryId: category!.id, slug: (await tx.product.count({ where: { slug } })) ? slugify(`${slug}-${r.sku}`) : slug } })
        if (stock !== undefined && !old?._count.variants && stock !== p.stock) await moveStock(tx, { productId: p.id, delta: stock - p.stock, reason: old ? "CORRECTION" : "RESTOCK", note: "CSV import", actorName: by.name })
      })
      if (old) result.updated++
      else result.created++
    } catch (e) {
      if (!(e instanceof RowProblem)) throw e
      result.problems.push(`Line ${i + 2}${r.sku ? ` (${r.sku})` : ""}: ${e.message}.`)
    }
  }
  return result
}
class RowProblem extends Error {}
const fail = (text: string): never => { throw new RowProblem(text) }
