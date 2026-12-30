import Link from "next/link"
import { notFound } from "next/navigation"
import { addCustomerNote, changeCredit, deleteCustomerNote, saveTags, startConversation, suspendCustomer } from "@/app/admin/people-actions"
import { Facts, Head, List, Panel } from "@/components/admin"
import { ActionButton, ActionForm, Dialog, Field, Submit } from "@/components/form"
import { Crumbs, Status } from "@/components/ui"
import { count, day, dayTime, money, showPhone } from "@/lib/format"
import { can, requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Customer" }
const REASON: Record<string, string> = { REFUND: "Refund", ORDER: "Used for an order", REFERRAL: "Referred a friend", ADJUSTMENT: "Changed by staff" }
export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("customers")
  const { id } = await params
  const c = await db.user.findUnique({ where: { id }, include: { orders: { orderBy: { createdAt: "desc" }, take: 50 }, addresses: true, notes: { orderBy: { createdAt: "desc" } }, walletEntries: { orderBy: { createdAt: "desc" }, take: 20 }, conversations: { orderBy: { lastMessageAt: "desc" }, take: 10 }, referredBy: { select: { id: true, name: true } }, seller: { select: { id: true, name: true } }, _count: { select: { referrals: true, returns: true, reviews: true } } } })
  if (!c) notFound()
  const kept = c.orders.filter((o) => !["CANCELLED", "RETURNED"].includes(o.status))
  const spent = kept.reduce((n, o) => n + o.total + o.walletUsed - o.refunded, 0)
  return (
    <>
      <Crumbs items={[{ label: "Customers", href: "/admin/customers" }, { label: c.name }]} />
      <div className="mt-2"><Head title={c.name} intro={c.isSuspended ? <span className="font-semibold text-bad">Blocked. This person cannot sign in.</span> : undefined}>
        {can(user, "support") && <Dialog trigger="Write a message" title={`Message to ${c.name}`} className="btn-primary btn-sm"><ActionForm action={startConversation} extra={{ userId: c.id }} success="Sent" className="space-y-4"><Field name="subject" label="Subject" required /><Field as="textarea" name="body" label="Message" required rows={6} /><Submit busy="Sending">Send</Submit></ActionForm></Dialog>}
        {c.phone && <a className="btn btn-line btn-sm" href={`https://wa.me/${c.phone}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        <ActionButton action={suspendCustomer} input={{ id: c.id, suspended: !c.isSuspended }} success={c.isSuspended ? "Unblocked" : "Blocked"} confirm={c.isSuspended ? undefined : `Block ${c.name}? They are signed out and cannot sign in again.`} className={c.isSuspended ? "btn-line btn-sm" : "btn-bad btn-sm"}>{c.isSuspended ? "Unblock" : "Block"}</ActionButton>
      </Head></div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-8">
          <section><h2 className="mb-1 text-xl">Orders</h2><List rows={c.orders} empty="No orders yet." columns={[{ label: "Order", cell: (o) => <Link className="link font-semibold" href={`/admin/orders/${o.code}`}>{o.code}</Link> }, { label: "When", cell: (o) => dayTime(o.createdAt) }, { label: "Total", num: true, cell: (o) => money(o.total) }, { label: "Payment", cell: (o) => <Status value={o.paymentStatus} /> }, { label: "Status", cell: (o) => <Status value={o.status} /> }]} /></section>
          <section><h2 className="mb-3 text-xl">Notes</h2>
            <ActionForm action={addCustomerNote} extra={{ id: c.id }} success="Note added" resetOnSuccess className="mb-3 flex flex-wrap items-end gap-2"><Field name="body" label="New note" required className="min-w-64 flex-1" placeholder="Only staff can read this" /><Submit className="btn-line">Add note</Submit></ActionForm>
            <ul className="divide-y divide-line border-y border-line">{c.notes.map((n) => <li key={n.id} className="flex items-start justify-between gap-4 py-2.5"><span><span className="text-ink">{n.body}</span><span className="block text-sm text-muted">{n.authorName}, {dayTime(n.createdAt)}</span></span><ActionButton action={deleteCustomerNote} input={{ id: n.id }} className="link" confirm="Delete this note?">Delete</ActionButton></li>)}{!c.notes.length && <li className="py-3">No notes yet.</li>}</ul>
          </section>
          {c.conversations.length > 0 && <section><h2 className="mb-1 text-xl">Messages</h2><List rows={c.conversations} empty="" columns={[{ label: "Subject", cell: (m) => <Link className="link" href={`/admin/inbox/${m.id}`}>{m.subject}</Link> }, { label: "Last message", cell: (m) => dayTime(m.lastMessageAt) }, { label: "Status", cell: (m) => <Status value={m.status} label={{ OPEN: "To answer", WAITING: "Waiting for the customer" }[m.status]} /> }]} /></section>}
        </div>
        <aside className="space-y-6">
          <Panel title="Details"><Facts items={[["Phone", c.phone && showPhone(c.phone)], ["Email", c.email], ["Customer since", day(c.createdAt)], ["Last seen", c.lastSeenAt && dayTime(c.lastSeenAt)], ["Orders", count(kept.length)], ["Spent", money(spent)], ["On average", kept.length ? money(Math.round(spent / kept.length / 100) * 100) : null], ["Returns", c._count.returns || null], ["Gets offers", c.marketingOptIn ? "Yes" : "No"], ["Referred by", c.referredBy && <Link className="link" href={`/admin/customers/${c.referredBy.id}`}>{c.referredBy.name}</Link>], ["Friends referred", c._count.referrals || null], ["Seller", c.seller && <Link className="link" href={`/admin/sellers/${c.seller.id}`}>{c.seller.name}</Link>]]} /></Panel>
          <Panel title="Tags"><ActionForm action={saveTags} extra={{ id: c.id }} success="Saved" className="space-y-3"><Field name="tags" label="Tags" hideLabel defaultValue={c.tags.split(",").join(", ")} hint="Separate with commas, for example school, wholesale. You can search for them." /><Submit className="btn-line btn-sm">Save tags</Submit></ActionForm></Panel>
          <Panel title="Store credit"><p className="cond mb-2 text-2xl font-bold text-ink">{money(c.walletBalance)}</p>
            {can(user, "payments") && <Dialog trigger="Change credit" title="Store credit"><ActionForm action={changeCredit} extra={{ id: c.id }} success="Saved" className="space-y-4"><Field as="select" name="how" label="Do this" options={[{ value: "ADD", label: "Add credit" }, { value: "TAKE", label: "Take credit away" }]} /><Field name="amount" label="Amount in taka" required inputMode="decimal" /><Field name="note" label="Reason" required /><Submit>Save</Submit></ActionForm></Dialog>}
            {c.walletEntries.length > 0 && <ul className="mt-3 divide-y divide-line border-t border-line">{c.walletEntries.map((e) => <li key={e.id} className="flex justify-between gap-3 py-1.5 text-[0.9375rem]"><span>{REASON[e.reason] ?? e.reason}{(e.reference || e.note) && `: ${e.reference ?? e.note}`}<span className="block text-muted">{day(e.createdAt)}</span></span><span className="nums text-ink">{money(e.amount)}</span></li>)}</ul>}
          </Panel>
          {c.addresses.length > 0 && <Panel title="Addresses"><ul className="space-y-2">{c.addresses.map((a) => <li key={a.id}><span className="text-ink">{a.label}</span><br />{a.name}, {showPhone(a.phone)}<br />{a.line1}, {a.area}, {a.district}</li>)}</ul></Panel>}
        </aside>
      </div>
    </>
  )
}
