import Link from "next/link"
import { Head, List } from "@/components/admin"
import { dayTime, plural } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Offers" }
export default async function Offers() {
  await requireStaff("marketing")
  const rows = await db.deal.findMany({ include: { _count: { select: { items: true } } }, orderBy: { startsAt: "desc" }, take: 100 })
  const now = new Date()
  const state = (d: (typeof rows)[number]) => (!d.isActive ? ["Off", "text-muted"] : d.endsAt < now ? ["Ended", "text-muted"] : d.startsAt > now ? ["Planned", "text-warn"] : ["Running", "text-good"])
  return (
    <>
      <Head title="Offers" intro="Lower prices for a limited time. They start and end by themselves, and appear on the home page and under Offers."><Link href="/admin/offers/new" className="btn btn-primary btn-sm">Add an offer</Link></Head>
      <List rows={rows} empty="No offers yet." columns={[{ label: "Offer", cell: (d) => <Link className="link font-semibold" href={`/admin/offers/${d.id}`}>{d.title}</Link> }, { label: "Products", cell: (d) => plural(d._count.items, "product") }, { label: "Starts", cell: (d) => dayTime(d.startsAt) }, { label: "Ends", cell: (d) => dayTime(d.endsAt) }, { label: "Status", cell: (d) => { const [text, tone] = state(d); return <span className={`font-semibold ${tone}`}>{text}</span> } }]} />
    </>
  )
}
