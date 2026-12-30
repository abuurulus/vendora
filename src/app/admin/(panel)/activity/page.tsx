import { Filters, Head, List } from "@/components/admin"
import { Pages, withParams } from "@/components/ui"
import { dayTime } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Activity" }
const PER_PAGE = 100
export default async function Activity({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireStaff("settings")
  const query = await searchParams
  const page = Math.max(1, Number(query.page) || 1)
  const where = query.q ? { OR: [{ actorName: { contains: query.q } }, { summary: { contains: query.q } }, { entity: { contains: query.q } }] } : {}
  const [rows, total] = await Promise.all([db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER_PAGE, take: PER_PAGE }), db.auditLog.count({ where })])
  return (
    <>
      <Head title="Activity" intro="Who changed what. This list cannot be edited." />
      <Filters base="/admin/activity" params={query} search="Name, order number or subject" />
      <List rows={rows} empty="Nothing here yet." columns={[{ label: "When", cell: (r) => <span className="whitespace-nowrap">{dayTime(r.createdAt)}</span> }, { label: "Who", cell: (r) => r.actorName }, { label: "What", long: true, cell: (r) => `${r.action.charAt(0).toUpperCase()}${r.action.slice(1)} ${r.entity}` }, { label: "Details", cell: (r) => r.summary }]} />
      <Pages page={page} pages={Math.ceil(total / PER_PAGE)} href={(n) => withParams("/admin/activity", query, { page: n })} />
    </>
  )
}
