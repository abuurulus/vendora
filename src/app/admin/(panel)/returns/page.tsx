import Link from "next/link"
import { decideReturn } from "@/app/admin/order-actions"
import { Filters, Head, List } from "@/components/admin"
import { ActionButton, ActionForm, Check, Dialog, Field, Submit } from "@/components/form"
import { Status } from "@/components/ui"
import { day, fromMinor, money, showPhone } from "@/lib/format"
import { paidFor } from "@/lib/pricing"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Returns" }
const LABEL: Record<string, string> = { REQUESTED: "New", APPROVED: "Waiting for the item", REFUNDED: "Refunded", REJECTED: "Declined" }
export default async function Returns({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaff("orders")
  const query = await searchParams
  const [rows, counts] = await Promise.all([
    db.returnRequest.findMany({ where: query.status ? { status: query.status } : { status: { in: ["REQUESTED", "APPROVED"] } }, include: { order: true, item: true, user: true }, orderBy: { createdAt: "desc" }, take: 200 }),
    db.returnRequest.groupBy({ by: ["status"], _count: true }),
  ])
  return (
    <>
      <Head title="Returns" intro="Accept a request, wait for the item, then refund. You can also refund straight away." />
      <Filters base="/admin/returns" params={query} tabs={[{ value: "", label: "Open" }, ...Object.entries(LABEL).map(([value, label]) => ({ value, label, count: counts.find((c) => c.status === value)?._count }))]} />
      <List rows={rows} empty="No returns here." columns={[
        { label: "Order", cell: (r) => <><Link className="link font-semibold" href={`/admin/orders/${r.order.code}`}>{r.order.code}</Link><span className="block text-sm text-muted">{day(r.createdAt)}</span></> },
        { label: "Item", cell: (r) => <><span className="text-ink">{r.qty} x {r.item.name}</span>{r.item.variantName && `, ${r.item.variantName}`}</> },
        { label: "Reason", long: true, cell: (r) => <>{r.reason}{r.details && <span className="block max-w-xs text-sm">{r.details}</span>}</> }, { label: "Customer", cell: (r) => <>{r.user.name}<span className="block text-sm text-muted">{showPhone(r.order.phone)}</span></> },
        { label: "Status", cell: (r) => <><Status value={r.status} label={LABEL[r.status]} />{r.refundAmount > 0 && <span className="block text-sm">{money(r.refundAmount)}</span>}{r.staffNote && <span className="block max-w-xs text-sm">{r.staffNote}</span>}</> },
        { label: "", num: true, cell: (r) => ["REQUESTED", "APPROVED"].includes(r.status) && (
          <span className="inline-flex gap-2">
            {r.status === "REQUESTED" && <ActionButton action={decideReturn} input={{ id: r.id, decision: "APPROVED" }} success="Customer was told to send it back">Accept</ActionButton>}
            <Dialog trigger="Refund" title={`Refund ${r.item.name}`} className="btn-primary btn-sm"><ActionForm action={decideReturn} extra={{ id: r.id, decision: "REFUNDED" }} success="Refunded" className="space-y-4"><Field name="amount" label="Amount in taka" required inputMode="decimal" defaultValue={fromMinor(Math.min(paidFor(r.order, r.item.unitPrice * r.qty), r.order.total + r.order.walletUsed - r.order.refunded))} hint={`The customer paid ${money(paidFor(r.order, r.item.unitPrice * r.qty))} for this.`} /><Field as="select" name="method" label="How" options={[{ value: "WALLET", label: "Store credit, straight away" }, { value: "MANUAL", label: "Send the money by hand" }]} /><Check name="restock" label="Put it back in stock" hint="Only if it can be sold again." /><Field name="note" label="Note" /><Submit>Refund</Submit></ActionForm></Dialog>
            <Dialog trigger="Decline" title="Decline this return"><ActionForm action={decideReturn} extra={{ id: r.id, decision: "REJECTED" }} success="Declined" className="space-y-4"><Field as="textarea" name="note" label="Why" hint="The customer sees this." required rows={3} /><Submit className="btn-bad">Decline</Submit></ActionForm></Dialog>
          </span>
        ) },
      ]} />
    </>
  )
}
