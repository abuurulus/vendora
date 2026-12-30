import Link from "next/link"
import { notFound } from "next/navigation"
import { adjustStockAction, deleteProduct, saveProductAction } from "@/app/admin/catalog-actions"
import { Head, List } from "@/components/admin"
import { ActionButton } from "@/components/form"
import { ProductForm } from "@/components/product-form"
import { StockDialog } from "@/components/stock-dialog"
import { Crumbs } from "@/components/ui"
import { count, dayTime, plural } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { productFormData } from "@/server/product-form"
import { STOCK_REASON } from "../../inventory/reasons"

export const metadata = { title: "Product" }
export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("catalog")
  const { id } = await params
  const p = id === "new" ? null : ((await db.product.findUnique({ where: { id }, include: { variants: { orderBy: { position: "asc" } }, tiers: { orderBy: { minQty: "asc" } }, seller: true, movements: { orderBy: { createdAt: "desc" }, take: 8 } } })) ?? notFound())
  const { version, ...form } = await productFormData(p)
  return (
    <>
      <Crumbs items={[{ label: "Products", href: "/admin/products" }, { label: p?.name ?? "New product" }]} />
      <div className="mt-2"><Head title={p?.name ?? "New product"} intro={p ? <>{count(p.stock)} in stock, {plural(p.soldCount, "piece")} sold{p.seller && <>, sold by <Link className="link" href={`/admin/sellers/${p.sellerId}`}>{p.seller.name}</Link></>}.</> : undefined}>
        {p && <><StockDialog action={adjustStockAction} productId={p.id} name={p.name} options={p.variants} /><a href={`/admin/print?type=tags&ids=${p.id}&copies=1`} target="_blank" className="btn btn-line btn-sm">Print price tag</a>{p.status === "ACTIVE" && <Link href={`/product/${p.slug}`} className="btn btn-line btn-sm">See it in the shop</Link>}</>}
      </Head></div>
      <ProductForm key={version} action={saveProductAction} {...form}>{p && <ActionButton action={deleteProduct} input={{ id: p.id }} goTo="/admin/products" success="Deleted" confirm={`Delete ${p.name}? This cannot be undone.`} className="btn-bad">Delete</ActionButton>}</ProductForm>
      {p && p.movements.length > 0 && <section className="mt-12"><h2 className="mb-1 text-xl">Latest stock changes</h2><List rows={p.movements} empty="" columns={[{ label: "When", cell: (m) => dayTime(m.createdAt) }, { label: "What", cell: (m) => `${STOCK_REASON[m.reason] ?? m.reason}${m.variantName ? `, ${m.variantName}` : ""}` }, { label: "Change", num: true, cell: (m) => (m.delta > 0 ? `+${m.delta}` : m.delta) }, { label: "Left", num: true, cell: (m) => m.balance }, { label: "Details", cell: (m) => [m.reference, m.note, m.actorName].filter(Boolean).join(", ") }]} /></section>}
    </>
  )
}
