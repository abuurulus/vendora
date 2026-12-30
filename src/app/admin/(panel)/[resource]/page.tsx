import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Filters, Head, List } from "@/components/admin"
import { Pages, withParams } from "@/components/ui"
import { requireStaff } from "@/server/auth"
import { RESOURCES } from "@/server/resources"

type Props = { params: Promise<{ resource: string }>; searchParams: Promise<{ q?: string; page?: string }> }
const PER_PAGE = 50
const find = (name: string) => (Object.hasOwn(RESOURCES, name) ? RESOURCES[name] : notFound())
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: find((await params).resource).title })

export default async function ResourceList({ params, searchParams }: Props) {
  const [{ resource }, query] = await Promise.all([params, searchParams])
  const r = find(resource)
  await requireStaff(r.permission)
  const page = Math.max(1, Number(query.page) || 1)
  const where = query.q && r.search ? { OR: r.search.map((f) => ({ [f]: { contains: query.q } })) } : {}
  const [rows, total] = await Promise.all([r.table().findMany({ where, orderBy: r.orderBy, include: r.include, skip: (page - 1) * PER_PAGE, take: PER_PAGE }), r.table().count({ where })])
  const base = `/admin/${resource}`
  return (
    <>
      <Head title={r.title} intro={r.intro}>{r.canAdd !== false && <Link href={`${base}/new`} className="btn btn-primary btn-sm">Add a {r.one}</Link>}</Head>
      {r.search && <Filters base={base} params={query} search={`Search ${r.title.toLowerCase()}`} />}
      <List rows={rows} empty={query.q ? "Nothing matches that search." : `No ${r.title.toLowerCase()} yet.`} columns={[{ label: r.one.charAt(0).toUpperCase() + r.one.slice(1), cell: (row) => <Link className="link font-semibold" href={`${base}/${row.id}`}>{r.name(row)}</Link> }, ...r.columns]} />
      <Pages page={page} pages={Math.ceil(total / PER_PAGE)} href={(n) => withParams(base, query, { page: n })} />
    </>
  )
}
