import type { Prisma } from "@prisma/client"
import type { ProductValues } from "@/components/product-form"
import { fromMinor, parseJson } from "@/lib/format"
import { db } from "./db"

/** Everything the product form needs, for staff and sellers alike. */
export async function productFormData(p: Prisma.ProductGetPayload<{ include: { variants: true; tiers: true } }> | null) {
  const [categories, brands] = await Promise.all([db.category.findMany({ include: { parent: true }, orderBy: [{ position: "asc" }, { name: "asc" }] }), db.brand.findMany({ orderBy: { name: "asc" } })])
  const images = [...new Set([p?.image, ...parseJson<string[]>(p?.images, [])].filter((i): i is string => Boolean(i)))]
  const values: ProductValues = {
    id: p?.id ?? null, name: p?.name ?? "", slug: p?.slug ?? "", sku: p?.sku ?? "", summary: p?.summary ?? "", description: p?.description ?? "", categoryId: p?.categoryId ?? "", brandId: p?.brandId ?? "", status: p?.status ?? "ACTIVE",
    price: fromMinor(p?.price), compareAtPrice: fromMinor(p?.compareAtPrice), costPrice: fromMinor(p?.costPrice), stock: "", lowStockAt: String(p?.lowStockAt ?? 5), minQty: String(p?.minQty ?? 1), unit: p?.unit ?? "pc", warrantyMonths: String(p?.warrantyMonths ?? 0),
    isFeatured: p?.isFeatured ?? false, metaTitle: p?.metaTitle ?? "", metaDescription: p?.metaDescription ?? "", images, specs: parseJson<[string, string][]>(p?.specs, []).map(([label, value]) => ({ label, value })),
    variants: (p?.variants ?? []).map((v) => ({ id: v.id, name: v.name, sku: v.sku, price: fromMinor(v.price), costPrice: fromMinor(v.costPrice), stock: String(v.stock) })), tiers: (p?.tiers ?? []).map((t) => ({ minQty: String(t.minQty), price: fromMinor(t.price) })),
  }
  // A new key starts the form afresh after saving. Stock is left out: a sale must not wipe what somebody is typing.
  const version = JSON.stringify({ ...values, variants: values.variants.map((v) => ({ ...v, stock: "" })) })
  return { version, values, categories: categories.map((c) => ({ value: c.id, label: c.parent ? `${c.parent.name}: ${c.name}` : c.name })), brands: brands.map((b) => ({ value: b.id, label: b.name })) }
}
