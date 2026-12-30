import Link from "next/link"
import { redirect } from "next/navigation"
import { Head, List } from "@/components/admin"
import { Status } from "@/components/ui"
import { count, dayTime, money, showPhone } from "@/lib/format"
import { can, requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Search" }
/** The search box at the top of the admin. An exact order number opens the order straight away. */
export default async function Find({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireStaff()
  const q = ((await searchParams).q ?? "").trim()
  const digits = q.replace(/\D/g, "").replace(/^0/, "")
  const phone = digits.length >= 5 ? [{ phone: { contains: digits } }] : []
  const [orders, customers, products] = q ? await Promise.all([
    can(user, "orders") ? db.order.findMany({ where: { OR: [{ code: { contains: q.toUpperCase() } }, { name: { contains: q } }, ...phone] }, orderBy: { createdAt: "desc" }, take: 20 }) : [],
    can(user, "customers") ? db.user.findMany({ where: { OR: [{ name: { contains: q } }, { email: { contains: q.toLowerCase() } }, ...phone] }, take: 20 }) : [],
    can(user, "catalog") ? db.product.findMany({ where: { OR: [{ name: { contains: q } }, { sku: { contains: q } }, { variants: { some: { sku: { contains: q } } } }] }, take: 20 }) : [],
  ]) : [[], [], []]
  if (orders.length === 1 && orders[0].code === q.toUpperCase()) redirect(`/admin/orders/${orders[0].code}`)
  return (
    <>
      <Head title={q ? `Results for “${q}”` : "Find"} intro={orders.length + customers.length + products.length ? undefined : "Nothing found. Try an order number, a phone number, or part of a name."} />
      {orders.length > 0 && <section className="mb-10"><h2 className="mb-1 text-xl">Orders</h2><List rows={orders} empty="" columns={[{ label: "Order", cell: (o) => <Link className="link font-semibold" href={`/admin/orders/${o.code}`}>{o.code}</Link> }, { label: "When", cell: (o) => dayTime(o.createdAt) }, { label: "Customer", cell: (o) => `${o.name} ${showPhone(o.phone)}` }, { label: "Total", num: true, cell: (o) => money(o.total) }, { label: "Status", cell: (o) => <Status value={o.status} /> }]} /></section>}
      {customers.length > 0 && <section className="mb-10"><h2 className="mb-1 text-xl">Customers</h2><List rows={customers} empty="" columns={[{ label: "Name", cell: (c) => <Link className="link font-semibold" href={`/admin/customers/${c.id}`}>{c.name}</Link> }, { label: "Phone", cell: (c) => c.phone && showPhone(c.phone) }, { label: "Email", cell: (c) => c.email }]} /></section>}
      {products.length > 0 && <section><h2 className="mb-1 text-xl">Products</h2><List rows={products} empty="" columns={[{ label: "Product", cell: (p) => <Link className="link font-semibold" href={`/admin/products/${p.id}`}>{p.name}</Link> }, { label: "Code", cell: (p) => p.sku }, { label: "Price", num: true, cell: (p) => money(p.price) }, { label: "Stock", num: true, cell: (p) => count(p.stock) }, { label: "Status", cell: (p) => <Status value={p.status} label={{ ACTIVE: "On sale", REVIEW: "To check" }[p.status]} /> }]} /></section>}
    </>
  )
}
