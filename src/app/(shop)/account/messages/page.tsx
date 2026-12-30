import type { Metadata } from "next"
import Link from "next/link"
import { Empty, Status } from "@/components/ui"
import { dayTime } from "@/lib/format"
import { requireUser } from "@/server/auth"
import { db } from "@/server/db"

export const metadata: Metadata = { title: "Messages" }
export default async function MessagesPage() {
  const user = await requireUser("/account/messages")
  const list = await db.conversation.findMany({ where: { userId: user.id }, orderBy: { lastMessageAt: "desc" }, take: 50 })
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4"><h1>Messages</h1><Link href="/contact" className="btn btn-primary btn-sm">Write to us</Link></div>
      {list.length === 0 && <Empty title="No messages"><p>Our answers to your questions appear here.</p></Empty>}
      <ul className="divide-y divide-line border-y border-line empty:hidden">{list.map((c) => <li key={c.id}><Link href={`/account/messages/${c.id}`} className="flex flex-wrap justify-between gap-x-6 py-3.5 hover:bg-panel"><span className="font-semibold text-ink">{c.subject}</span><span className="text-[0.9375rem]"><Status value={c.status} label={c.status === "WAITING" ? "We answered" : c.status === "CLOSED" ? "Closed" : "Waiting for us"} />, {dayTime(c.lastMessageAt)}</span></Link></li>)}</ul>
    </>
  )
}
