import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ActionForm, Field, Submit } from "@/components/form"
import { Crumbs } from "@/components/ui"
import { cx, dayTime } from "@/lib/format"
import { requireUser } from "@/server/auth"
import { db } from "@/server/db"
import { replyMessage } from "../../../account-actions"

export const metadata: Metadata = { title: "Message" }
export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("/account/messages")
  const c = await db.conversation.findFirst({ where: { id: (await params).id, userId: user.id }, include: { messages: { where: { isInternal: false }, orderBy: { createdAt: "asc" } } } })
  if (!c) notFound()
  return (
    <>
      <Crumbs items={[{ label: "Messages", href: "/account/messages" }, { label: c.subject }]} />
      <h1 className="mt-3">{c.subject}</h1>
      <ol className="mt-6 max-w-2xl space-y-4">{c.messages.map((m) => <li key={m.id} className={cx("border-l-4 py-1 pl-4", m.fromStaff ? "border-brand" : "border-line")}><p className="text-[0.9375rem] text-muted"><strong className="text-ink">{m.fromStaff ? m.authorName : "You"}</strong>, {dayTime(m.createdAt)}</p><p className="mt-1 whitespace-pre-line">{m.body}</p></li>)}</ol>
      <ActionForm action={replyMessage} extra={{ id: c.id }} resetOnSuccess success="Sent" className="mt-8 max-w-2xl space-y-3"><Field name="body" label="Your reply" as="textarea" required /><Submit busy="Sending">Send reply</Submit></ActionForm>
    </>
  )
}
