import { Head } from "@/components/admin"
import { Crumbs } from "@/components/ui"
import { requireStaff } from "@/server/auth"
import { ImportForm } from "./import-form"

export const metadata = { title: "Import products" }
const COLUMNS = [["sku", "The product code. Needed on every line."], ["name, category, price", "Needed for new products."], ["old_price, cost", "In taka."], ["stock, low_stock_at", "Whole numbers. A changed stock is recorded as a correction."], ["status", "draft, active or archived."], ["brand", "Added by itself if it is new."], ["summary, unit, warranty_months", "Optional."]]
export default async function Import() {
  await requireStaff("catalog")
  return (
    <>
      <Crumbs items={[{ label: "Products", href: "/admin/products" }, { label: "Import" }]} />
      <div className="mt-2"><Head title="Import products" intro="Update many products at once from Excel or Google Sheets. Start from your own list, so the columns are right." ><a href="/api/export/products" download className="btn btn-line btn-sm">Download the current list</a></Head></div>
      <div className="grid items-start gap-10 lg:grid-cols-2">
        <ImportForm />
        <div><h2 className="mb-2 text-xl">Columns</h2><dl className="divide-y divide-line border-y border-line">{COLUMNS.map(([k, v]) => <div key={k} className="py-2"><dt className="font-semibold text-ink">{k}</dt><dd>{v}</dd></div>)}</dl><p className="mt-3">Products are matched by their code. An empty cell leaves that value as it is.</p></div>
      </div>
    </>
  )
}
