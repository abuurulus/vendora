import Link from "next/link"
import { Filters, Head, List } from "@/components/admin"
import { Status } from "@/components/ui"
import { dayTime } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Inbox" }
const LABEL: Record<string, string> = { OPEN: "To answer", WAITING: "Waiting for the customer", CLOSED: "Closed" }
export default async function Inbox({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  await requireStaff("support")
  const query = await searchParams
  const [rows, counts] = await Promise.all([
    db.conversation.findMany({ where: { status: query.status || "OPEN", ...(query.q ? { OR: [{ subject: { contains: query.q } }, { name: { contains: query.q } }, { orderCode: { contains: query.q.toUpperCase() } }] } : {}) }, include: { messages: { orderBy: { createdAt: "desc" }, take: 1 } }, orderBy: { lastMessageAt: "desc" }, take: 100 }),
    db.conversation.groupBy({ by: ["status"], _count: true }),
  ])
  return (
    <>
      <Head title="Inbox" intro="Messages from the contact page and from customers’ accounts." />
      <Filters base="/admin/inbox" params={query} tabs={Object.entries(LABEL).map(([value, label]) => ({ value: value === "OPEN" ? "" : value, label, count: value === "CLOSED" ? undefined : counts.find((c) => c.status === value)?._count }))} search="Subject, name or order" />
      <List rows={rows} empty={query.status || query.q ? "Nothing here." : "Everything has been answered."} columns={[
        { label: "Subject", cell: (c) => <><Link className="link font-semibold" href={`/admin/inbox/${c.id}`}>{c.subject}</Link><span className="block max-w-lg truncate text-[0.9375rem]">{c.messages[0]?.body}</span></> }, { label: "From", cell: (c) => c.name }, { label: "Order", cell: (c) => c.orderCode && <Link className="link" href={`/admin/orders/${c.orderCode}`}>{c.orderCode}</Link> },
        { label: "Colleague", cell: (c) => c.assignee }, { label: "Last message", cell: (c) => <span className="whitespace-nowrap">{dayTime(c.lastMessageAt)}</span> }, { label: "Status", cell: (c) => <Status value={c.status} label={LABEL[c.status]} /> },
      ]} />
    </>
  )
}
