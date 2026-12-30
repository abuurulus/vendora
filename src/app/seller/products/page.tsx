import Link from "next/link"
import { Filters, Head, List } from "@/components/admin"
import { Photo } from "@/components/product-card"
import { StockDialog } from "@/components/stock-dialog"
import { Status } from "@/components/ui"
import { count, money } from "@/lib/format"
import { requireSeller } from "@/server/auth"
import { db } from "@/server/db"
import { adjustMyStock } from "../actions"

export const metadata = { title: "Products" }
export default async function SellerProducts({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { seller } = await requireSeller()
  const query = await searchParams
  const products = await db.product.findMany({ where: { sellerId: seller.id, ...(query.status ? { status: query.status } : {}), ...(query.q ? { OR: [{ name: { contains: query.q } }, { sku: { contains: query.q } }] } : {}) }, include: { variants: { orderBy: { position: "asc" } } }, orderBy: { updatedAt: "desc" }, take: 300 })
  return (
    <>
      <Head title="Products"><Link href="/seller/products/new" className="btn btn-primary btn-sm">Add a product</Link></Head>
      <Filters base="/seller/products" params={query} tabs={[{ value: "", label: "All" }, { value: "ACTIVE", label: "On sale" }, { value: "REVIEW", label: "Being checked" }, { value: "DRAFT", label: "Drafts" }, { value: "ARCHIVED", label: "Archived" }]} search="Name or code" />
      <List rows={products} empty="No products here. Add your first one." columns={[
        { label: "Product", cell: (p) => <span className="flex min-w-56 items-center gap-3"><Photo src={p.image} sizes="44px" className="size-11 shrink-0" /><span><Link className="link font-semibold" href={`/seller/products/${p.id}`}>{p.name}</Link><span className="block text-sm text-muted">{p.sku}</span></span></span> },
        { label: "Price", num: true, cell: (p) => money(p.price) }, { label: "Stock", num: true, cell: (p) => <span className={p.stock <= p.lowStockAt ? "font-semibold text-warn" : undefined}>{count(p.stock)}</span> }, { label: "Sold", num: true, cell: (p) => count(p.soldCount) },
        { label: "Status", cell: (p) => <Status value={p.status} label={{ ACTIVE: "On sale", REVIEW: "Being checked" }[p.status]} /> }, { label: "", num: true, cell: (p) => <StockDialog action={adjustMyStock} productId={p.id} name={p.name} options={p.variants} /> },
      ]} />
    </>
  )
}
