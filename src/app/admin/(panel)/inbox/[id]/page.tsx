import Link from "next/link"
import { notFound } from "next/navigation"
import { replyToConversation, updateConversation } from "@/app/admin/people-actions"
import { Facts, Head, Panel } from "@/components/admin"
import { ActionButton, ActionForm, Check, Field, Submit } from "@/components/form"
import { Crumbs } from "@/components/ui"
import { cx, dayTime, showPhone } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Message" }
export default async function Thread({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("support")
  const c = await db.conversation.findUnique({ where: { id: (await params).id }, include: { messages: { orderBy: { createdAt: "asc" } } } })
  if (!c) notFound()
  return (
    <>
      <Crumbs items={[{ label: "Inbox", href: "/admin/inbox" }, { label: c.subject }]} />
      <div className="mt-2"><Head title={c.subject}>{c.assignee !== user.name && <ActionButton action={updateConversation} input={{ id: c.id, take: true }} success="It is yours">I will answer this</ActionButton>}{c.status === "CLOSED" ? <ActionButton action={updateConversation} input={{ id: c.id, status: "OPEN" }} success="Opened again">Open again</ActionButton> : <ActionButton action={updateConversation} input={{ id: c.id, status: "CLOSED" }} success="Closed" goTo="/admin/inbox">Close</ActionButton>}</Head></div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div>
          <ul className="space-y-4">{c.messages.map((m) => <li key={m.id} className={cx("max-w-2xl border-l-4 py-1 pl-4", m.isInternal ? "border-line bg-panel" : m.fromStaff ? "border-ink" : "border-brand")}><p className="text-sm text-muted">{m.authorName}{m.isInternal && ", only colleagues can read this"}, {dayTime(m.createdAt)}</p><p className="whitespace-pre-line text-ink">{m.body}</p></li>)}</ul>
          <ActionForm action={replyToConversation} extra={{ id: c.id }} success="Sent" resetOnSuccess className="mt-6 max-w-2xl space-y-3 border-t border-line pt-5"><Field as="textarea" name="body" label="Your answer" required rows={5} hint={c.email || c.phone ? `Goes to ${c.email ?? showPhone(c.phone!)}${c.userId ? " and to their account" : ""}.` : "They read it in their account."} /><Check name="isInternal" label="Only for colleagues, do not send it" /><Submit busy="Sending">Send</Submit></ActionForm>
        </div>
        <Panel title="From"><Facts items={[["Name", c.userId ? <Link key="n" className="link" href={`/admin/customers/${c.userId}`}>{c.name}</Link> : c.name], ["Email", c.email], ["Phone", c.phone && showPhone(c.phone)], ["Order", c.orderCode && <Link key="o" className="link" href={`/admin/orders/${c.orderCode}`}>{c.orderCode}</Link>], ["Colleague", c.assignee]]} /></Panel>
      </div>
    </>
  )
}
