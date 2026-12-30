import Link from "next/link"
import { Head, List } from "@/components/admin"
import { Status } from "@/components/ui"
import { count, dayTime } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { AUDIENCES } from "@/server/campaigns"
import { db } from "@/server/db"

export const metadata = { title: "Email and SMS" }
export default async function Campaigns() {
  await requireStaff("marketing")
  const [rows, log] = await Promise.all([db.campaign.findMany({ orderBy: { createdAt: "desc" }, take: 100 }), db.messageLog.findMany({ where: { status: "FAILED" }, orderBy: { createdAt: "desc" }, take: 10 })])
  return (
    <>
      <Head title="Email and SMS" intro="One message to a group of customers. Only people who agreed to offers get it."><Link href="/admin/campaigns/new" className="btn btn-primary btn-sm">Write a message</Link></Head>
      <List rows={rows} empty="No messages yet." columns={[{ label: "Message", cell: (c) => <Link className="link font-semibold" href={`/admin/campaigns/${c.id}`}>{c.subject || c.body.slice(0, 60)}</Link> }, { label: "Sent by", cell: (c) => (c.channel === "SMS" ? "SMS" : "Email") }, { label: "To", cell: (c) => AUDIENCES[c.audience] }, { label: "When", cell: (c) => dayTime(c.sentAt ?? c.createdAt) }, { label: "Delivered to the service", num: true, cell: (c) => (c.status === "DRAFT" ? "" : `${count(c.sentCount)}${c.failCount ? `, ${count(c.failCount)} failed` : ""}`) }, { label: "Status", cell: (c) => <Status value={c.status} label={{ SENDING: "Sending", SENT: "Sent" }[c.status]} /> }]} />
      {log.length > 0 && <section className="mt-12"><h2 className="mb-1 text-xl">Messages that did not go out</h2><p className="mb-2">All kinds, including order updates.</p><List rows={log} empty="" columns={[{ label: "When", cell: (m) => dayTime(m.createdAt) }, { label: "To", cell: (m) => m.recipient }, { label: "By", cell: (m) => m.channel }, { label: "Problem", long: true, cell: (m) => m.error }]} /></section>}
    </>
  )
}
