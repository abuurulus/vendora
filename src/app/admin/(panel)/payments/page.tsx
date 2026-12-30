import Link from "next/link"
import { approvePayment, rejectPayment, settleRefund } from "@/app/admin/order-actions"
import { Filters, Head, List } from "@/components/admin"
import { ActionButton, ActionForm, Dialog, Field, Submit } from "@/components/form"
import { Pages, Status, withParams } from "@/components/ui"
import { PAYMENT_METHODS } from "@/lib/constants"
import { dayTime, money, showPhone } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Payments" }
const PER_PAGE = 50
export default async function Payments({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string }> }) {
  await requireStaff("payments")
  const query = await searchParams
  const page = Math.max(1, Number(query.page) || 1)
  const [toCheck, toSend] = [{ kind: "CHARGE", status: "REVIEW" }, { kind: "REFUND", status: "REVIEW" }]
  const where = { ...(query.tab === "refunds" ? toSend : query.tab === "all" ? {} : toCheck), ...(query.q ? { OR: [{ txnId: { contains: query.q } }, { order: { code: { contains: query.q.toUpperCase() } } }] } : {}) }
  const [rows, total, check, send] = await Promise.all([db.payment.findMany({ where, include: { order: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER_PAGE, take: PER_PAGE }), db.payment.count({ where }), db.payment.count({ where: toCheck }), db.payment.count({ where: toSend })])
  return (
    <>
      <Head title="Payments" intro={query.tab === "all" ? "Everything that came in or went out." : query.tab === "refunds" ? "Send these back by hand, then enter the reference." : "Look up the transaction ID in your bKash, Nagad or bank app before you approve."} />
      <Filters base="/admin/payments" params={query} name="tab" tabs={[{ value: "", label: "To check", count: check }, { value: "refunds", label: "Refunds to send", count: send }, { value: "all", label: "All payments" }]} search="Order or transaction ID" />
      <List rows={rows} empty={query.q ? "Nothing matches." : "Nothing is waiting here."} columns={[
        { label: "Order", cell: (p) => <><Link className="link font-semibold" href={`/admin/orders/${p.order.code}`}>{p.order.code}</Link><span className="block text-sm text-muted">{dayTime(p.createdAt)}</span></> }, { label: "Customer", cell: (p) => <>{p.order.name}<span className="block text-sm text-muted">{p.order.phone && showPhone(p.order.phone)}</span></> },
        { label: "Method", cell: (p) => PAYMENT_METHODS[p.provider]?.label ?? p.provider }, { label: "Transaction ID", cell: (p) => (p.txnId?.startsWith("staff-") ? "Entered by staff" : p.txnId) }, { label: "Amount", num: true, cell: (p) => <strong className="text-ink">{money(p.kind === "REFUND" ? -p.amount : p.amount)}</strong> },
        { label: "Status", cell: (p) => <Status value={p.status} label={p.status === "REVIEW" ? (p.kind === "REFUND" ? "To be sent" : "To check") : p.status === "STARTED" ? "Not finished" : p.status === "SUCCEEDED" ? "Done" : "Failed"} /> },
        { label: "", num: true, cell: (p) => p.status === "REVIEW" && (p.kind === "CHARGE"
          ? <span className="inline-flex gap-2"><ActionButton action={approvePayment} input={{ id: p.id }} className="btn-primary btn-sm" success="Payment approved">It arrived</ActionButton><ActionButton action={rejectPayment} input={{ id: p.id }} success="Customer was told" confirm="Tell the customer that this payment was not found?">Not found</ActionButton></span>
          : <Dialog trigger="Mark as sent" title={`Refund of ${money(p.amount)}`} className="btn-primary btn-sm"><ActionForm action={settleRefund} extra={{ id: p.id }} success="Refund recorded" className="space-y-4"><p>Send the money to {p.order.name}{p.order.phone && `, ${showPhone(p.order.phone)}`}, then enter the reference.</p><Field name="txnId" label="Transaction ID" required /><Submit>Save</Submit></ActionForm></Dialog>) },
      ]} />
      <Pages page={page} pages={Math.ceil(total / PER_PAGE)} href={(n) => withParams("/admin/payments", query, { page: n })} />
    </>
  )
}
