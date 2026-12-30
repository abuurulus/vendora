import Link from "next/link"
import { bulkProducts } from "@/app/admin/catalog-actions"
import { Filters, Head, List } from "@/components/admin"
import { ActionForm, Field, Submit } from "@/components/form"
import { Photo } from "@/components/product-card"
import { Pages, Status, withParams } from "@/components/ui"
import { count, money, plural } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { PrintTicked } from "../orders/print-ticked"

export const metadata = { title: "Products" }
const PER_PAGE = 40
const LABEL: Record<string, string> = { ACTIVE: "On sale", DRAFT: "Drafts", REVIEW: "To check", ARCHIVED: "Archived" }
/** The price of a product is that of its cheapest option, so compare it with what that option cost. */
function margin(p: { price: number; costPrice: number | null; variants: { price: number | null; costPrice: number | null }[] }): string {
  const cost = p.variants.find((v) => v.price === p.price)?.costPrice ?? p.costPrice
  return cost == null ? "" : `${Math.round(((p.price - cost) / p.price) * 100)}%`
}
export default async function Products({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; category?: string; page?: string }> }) {
  await requireStaff("catalog")
  const query = await searchParams
  const page = Math.max(1, Number(query.page) || 1)
  const where = { ...(query.status ? { status: query.status } : {}), ...(query.category ? { categoryId: query.category } : {}), ...(query.q ? { OR: [{ name: { contains: query.q } }, { sku: { contains: query.q } }, { variants: { some: { sku: { contains: query.q } } } }] } : {}) }
  const [products, total, byStatus, categories] = await Promise.all([
    db.product.findMany({ where, include: { category: true, seller: { select: { name: true } }, variants: { select: { price: true, costPrice: true } } }, orderBy: { updatedAt: "desc" }, skip: (page - 1) * PER_PAGE, take: PER_PAGE }),
    db.product.count({ where }), db.product.groupBy({ by: ["status"], _count: true }), db.category.findMany({ orderBy: { position: "asc" } }),
  ])
  return (
    <>
      <Head title="Products" intro={`${plural(total, "product")}${query.status || query.q || query.category ? " match" : " in total"}.`}><a href="/api/export/products" download className="btn btn-line btn-sm">Download as CSV</a><Link href="/admin/products/import" className="btn btn-line btn-sm">Import CSV</Link><Link href="/admin/products/new" className="btn btn-primary btn-sm">Add a product</Link></Head>
      <Filters base="/admin/products" params={query} tabs={[{ value: "", label: "All" }, ...Object.entries(LABEL).map(([value, label]) => ({ value, label, count: byStatus.find((g) => g.status === value)?._count }))]} search="Name or code">
        <select name="category" defaultValue={query.category ?? ""} aria-label="Category" className="input min-h-10 w-auto"><option value="">Any category</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </Filters>
      <ActionForm action={bulkProducts}>
        <List rows={products} select={(p) => p.name} empty="No products match." columns={[
          { label: "Product", cell: (p) => <span className="flex min-w-60 items-center gap-3"><Photo src={p.image} sizes="44px" className="size-11 shrink-0" /><span><Link className="link font-semibold" href={`/admin/products/${p.id}`}>{p.name}</Link><span className="block text-sm text-muted">{p.sku}{p.variants.length > 0 && `, ${plural(p.variants.length, "option")}`}</span></span></span> },
          { label: "Category", cell: (p) => p.category.name }, { label: "Sold by", cell: (p) => p.seller?.name ?? "Us" }, { label: "Price", num: true, cell: (p) => money(p.price) },
          { label: "Margin", num: true, cell: (p) => (p.seller ? "" : margin(p)) }, { label: "Stock", num: true, cell: (p) => <span className={p.stock <= p.lowStockAt ? "font-semibold text-warn" : undefined}>{count(p.stock)}</span> },
          { label: "Sold", num: true, cell: (p) => count(p.soldCount) }, { label: "Status", cell: (p) => <Status value={p.status} label={{ ACTIVE: "On sale", REVIEW: "To check" }[p.status]} /> },
        ]} />
        {products.length > 0 && (
          <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line bg-white py-3">
            <span>With the ticked products:</span><Field as="select" name="job" label="Do this" hideLabel options={[{ value: "ACTIVE", label: "Put on sale" }, { value: "DRAFT", label: "Hide as draft" }, { value: "ARCHIVED", label: "Archive" }, { value: "PRICE", label: "Change price by this percent" }]} />
            <Field name="change" label="Percent" hideLabel placeholder="5 or -10" className="w-28" /><Submit className="btn-primary btn-sm">Go</Submit><PrintTicked type="tags">Print price tags</PrintTicked>
          </div>
        )}
      </ActionForm>
      <Pages page={page} pages={Math.ceil(total / PER_PAGE)} href={(n) => withParams("/admin/products", query, { page: n })} />
    </>
  )
}
