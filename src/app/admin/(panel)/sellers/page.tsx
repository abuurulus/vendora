import Link from "next/link"
import { Filters, Head, List } from "@/components/admin"
import { Status } from "@/components/ui"
import { count, day, money, percent, showPhone } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { getSettings } from "@/server/settings"

export const metadata = { title: "Sellers" }
const LABEL: Record<string, string> = { PENDING: "Applied", ACTIVE: "Selling", SUSPENDED: "Suspended", REJECTED: "Declined" }
export default async function Sellers({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  await requireStaff("sellers")
  const query = await searchParams
  const [rows, counts, balances, { sellers }] = await Promise.all([
    db.seller.findMany({ where: { ...(query.status ? { status: query.status } : {}), ...(query.q ? { OR: [{ name: { contains: query.q } }, { phone: { contains: query.q.replace(/\D/g, "").replace(/^0/, "") || "-" } }] } : {}) }, include: { _count: { select: { products: { where: { status: "ACTIVE" } }, items: true } } }, orderBy: { createdAt: "desc" }, take: 300 }),
    db.seller.groupBy({ by: ["status"], _count: true }), db.sellerEntry.groupBy({ by: ["sellerId"], _sum: { amount: true } }), getSettings(),
  ])
  return (
    <>
      <Head title="Sellers" intro={`People who sell in your shop. The normal commission is ${percent(sellers.commissionBps)}.`}><Link href="/admin/settings/sellers" className="btn btn-line btn-sm">Seller rules</Link></Head>
      <Filters base="/admin/sellers" params={query} tabs={[{ value: "", label: "All" }, ...Object.entries(LABEL).map(([value, label]) => ({ value, label, count: counts.find((c) => c.status === value)?._count }))]} search="Shop name or phone" />
      <List rows={rows} empty="No sellers here." columns={[
        { label: "Shop", cell: (s) => <><Link className="link font-semibold" href={`/admin/sellers/${s.id}`}>{s.name}</Link><span className="block text-sm text-muted">Since {day(s.createdAt)}</span></> }, { label: "Phone", cell: (s) => showPhone(s.phone) }, { label: "District", cell: (s) => s.district }, { label: "Products", num: true, cell: (s) => count(s._count.products) }, { label: "Lines sold", num: true, cell: (s) => count(s._count.items) },
        { label: "Commission", num: true, cell: (s) => (s.commissionBps == null ? "Normal" : percent(s.commissionBps)) }, { label: "Balance", num: true, cell: (s) => money(balances.find((b) => b.sellerId === s.id)?._sum.amount ?? 0) }, { label: "Status", cell: (s) => <Status value={s.status} label={LABEL[s.status]} /> },
      ]} />
    </>
  )
}
