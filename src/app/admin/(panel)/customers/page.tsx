import Link from "next/link"
import { Filters, Head, List } from "@/components/admin"
import { Pages, withParams } from "@/components/ui"
import { count, day, money, plural, showPhone } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { segment, SEGMENTS } from "@/server/customers"
import { db } from "@/server/db"

export const metadata = { title: "Customers" }
const PER_PAGE = 40
const COUNTED = { status: { notIn: ["CANCELLED", "RETURNED"] } }
export default async function Customers({ searchParams }: { searchParams: Promise<{ group?: string; q?: string; page?: string }> }) {
  await requireStaff("customers")
  const query = await searchParams
  const page = Math.max(1, Number(query.page) || 1)
  const q = query.q ?? ""
  const digits = q.replace(/\D/g, "").replace(/^0/, "")
  const slice = { skip: (page - 1) * PER_PAGE, take: PER_PAGE }
  const top = (intro: string) => <><Head title="Customers" intro={intro}><a href="/api/export/customers" download className="btn btn-line btn-sm">Download as CSV</a></Head><Filters base="/admin/customers" params={query} name="group" tabs={[{ value: "", label: "With an account" }, { value: "GUEST", label: "Ordered as guest" }, ...Object.entries(SEGMENTS).map(([value, label]) => ({ value, label }))]} search="Name, phone, email or tag" /></>
  const pager = (total: number) => <Pages page={page} pages={Math.ceil(total / PER_PAGE)} href={(n) => withParams("/admin/customers", query, { page: n })} />

  if (query.group === "GUEST") {
    const where = { userId: null, channel: "WEB", ...(q ? { OR: [{ name: { contains: q } }, ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : [])] } : {}) }
    const groups = await db.order.groupBy({ by: ["phone"], where, _count: true, _sum: { total: true }, _max: { createdAt: true, name: true }, orderBy: { _max: { createdAt: "desc" } }, ...slice })
    const total = (await db.order.findMany({ where, distinct: ["phone"], select: { phone: true } })).length
    return <>{top(`${plural(total, "phone number")} ordered without an account.`)}<List rows={groups.map((g) => ({ ...g, id: g.phone }))} empty="Nobody yet." columns={[{ label: "Name", cell: (g) => <Link className="link font-semibold" href={`/admin/orders?q=${showPhone(g.phone)}`}>{g._max.name}</Link> }, { label: "Phone", cell: (g) => showPhone(g.phone) }, { label: "Orders", num: true, cell: (g) => g._count }, { label: "Total", num: true, cell: (g) => money(g._sum.total ?? 0) }, { label: "Last order", cell: (g) => day(g._max.createdAt!) }]} />{pager(total)}</>
  }

  const where = { AND: [{ role: { in: ["CUSTOMER", "SELLER"] } }, await segment(query.group), q ? { OR: [{ name: { contains: q } }, { email: { contains: q.toLowerCase() } }, { tags: { contains: q } }, ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : [])] } : {}] }
  const [people, total] = await Promise.all([db.user.findMany({ where, orderBy: { createdAt: "desc" }, ...slice }), db.user.count({ where })])
  const spent = await db.order.groupBy({ by: ["userId"], where: { userId: { in: people.map((p) => p.id) }, ...COUNTED }, _count: true, _sum: { total: true, walletUsed: true, refunded: true }, _max: { createdAt: true } })
  const of = (id: string) => spent.find((s) => s.userId === id)
  return (
    <>
      {top(plural(total, "customer"))}
      <List rows={people} empty="No customers match." columns={[
        { label: "Name", cell: (p) => <><Link className="link font-semibold" href={`/admin/customers/${p.id}`}>{p.name}</Link>{p.isSuspended && <span className="ml-2 font-semibold text-bad">Blocked</span>}{p.tags && <span className="block text-sm text-muted">{p.tags.split(",").join(", ")}</span>}</> },
        { label: "Contact", cell: (p) => <>{p.phone && showPhone(p.phone)}{p.email && <span className="block text-sm">{p.email}</span>}</> }, { label: "Orders", num: true, cell: (p) => count(of(p.id)?._count ?? 0) },
        { label: "Spent", num: true, cell: (p) => { const s = of(p.id)?._sum; return s ? money((s.total ?? 0) + (s.walletUsed ?? 0) - (s.refunded ?? 0)) : "" } }, { label: "Last order", cell: (p) => { const d = of(p.id)?._max.createdAt; return d ? day(d) : "" } }, { label: "Since", cell: (p) => day(p.createdAt) },
      ]} />
      {pager(total)}
    </>
  )
}
