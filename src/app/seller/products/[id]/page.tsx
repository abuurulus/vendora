import Link from "next/link"
import { notFound } from "next/navigation"
import { Head } from "@/components/admin"
import { ProductForm } from "@/components/product-form"
import { StockDialog } from "@/components/stock-dialog"
import { Crumbs, Status } from "@/components/ui"
import { requireSeller } from "@/server/auth"
import { db } from "@/server/db"
import { productFormData } from "@/server/product-form"
import { adjustMyStock, saveMyProduct } from "../../actions"

export const metadata = { title: "Product" }
export default async function SellerProduct({ params }: { params: Promise<{ id: string }> }) {
  const { seller } = await requireSeller()
  const { id } = await params
  const p = id === "new" ? null : ((await db.product.findFirst({ where: { id, sellerId: seller.id }, include: { variants: { orderBy: { position: "asc" } }, tiers: { orderBy: { minQty: "asc" } } } })) ?? notFound())
  const { version, ...form } = await productFormData(p)
  return (
    <>
      <Crumbs items={[{ label: "Products", href: "/seller/products" }, { label: p?.name ?? "New product" }]} />
      <div className="mt-2"><Head title={p?.name ?? "New product"} intro={p ? <><Status value={p.status} label={{ ACTIVE: "On sale", REVIEW: "The shop is checking it" }[p.status]} />, {p.stock} in stock.</> : undefined}>{p && <StockDialog action={adjustMyStock} productId={p.id} name={p.name} options={p.variants} />}{p?.status === "ACTIVE" && <Link href={`/product/${p.slug}`} className="btn btn-line btn-sm">See it in the shop</Link>}</Head></div>
      <ProductForm key={version} seller action={saveMyProduct} {...form} values={{ ...form.values, status: form.values.status === "REVIEW" ? "ACTIVE" : form.values.status, costPrice: "" }} />
    </>
  )
}
