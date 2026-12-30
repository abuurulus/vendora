import Link from "next/link"
import { decidePayout } from "@/app/admin/order-actions"
import { Filters, Head, List } from "@/components/admin"
import { ActionForm, Dialog, Field, Submit } from "@/components/form"
import { Status } from "@/components/ui"
import { day, money, payoutTo } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Payouts" }
export default async function Payouts({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaff("payments")
  const query = await searchParams
  const rows = await db.payout.findMany({ where: { status: query.status || "REQUESTED" }, include: { seller: true }, orderBy: { createdAt: "desc" }, take: 200 })
  const sums = await db.sellerEntry.groupBy({ by: ["sellerId"], where: { sellerId: { in: rows.map((p) => p.sellerId) } }, _sum: { amount: true } })
  const balance = (sellerId: string) => Math.max(0, sums.find((s) => s.sellerId === sellerId)?._sum.amount ?? 0)
  return (
    <>
      <Head title="Payouts" intro="Sellers ask for their money here. Send it first, then enter the reference." />
      <Filters base="/admin/payouts" params={query} tabs={[{ value: "", label: "To pay" }, { value: "PAID", label: "Paid" }, { value: "REJECTED", label: "Declined" }]} />
      <List rows={rows} empty="Nothing here." columns={[
        { label: "Seller", cell: (p) => <Link className="link font-semibold" href={`/admin/sellers/${p.sellerId}`}>{p.seller.name}</Link> }, { label: "Asked on", cell: (p) => day(p.createdAt) }, { label: "Send to", cell: (p) => payoutTo(p.method, p.account) },
        { label: "Amount", num: true, cell: (p) => <strong className="text-ink">{money(p.amount)}</strong> }, { label: "Status", cell: (p) => <><Status value={p.status} label={p.status === "REQUESTED" ? "To pay" : undefined} />{p.reference && <span className="block text-sm">{p.reference}</span>}{p.status === "REQUESTED" && balance(p.sellerId) < p.amount && <span className="block text-sm whitespace-normal">Only {money(balance(p.sellerId))} is left after returns. Decline it, so that they can ask again.</span>}</> },
        { label: "", num: true, cell: (p) => p.status === "REQUESTED" && (
          <span className="inline-flex gap-2">
            {balance(p.sellerId) >= p.amount && <Dialog trigger="Mark as paid" title={`Pay ${p.seller.name} ${money(p.amount)}`} className="btn-primary btn-sm"><ActionForm action={decidePayout} extra={{ id: p.id, paid: true }} success="Payout recorded" className="space-y-4"><Field name="reference" label="Transaction ID or cheque number" required /><Submit>Save</Submit></ActionForm></Dialog>}
            <Dialog trigger="Decline" title="Decline this payout"><ActionForm action={decidePayout} extra={{ id: p.id, paid: false }} success="Declined" className="space-y-4"><Field name="reference" label="Reason" hint="The seller sees this. The money stays in their balance." /><Submit className="btn-bad">Decline</Submit></ActionForm></Dialog>
          </span>
        ) },
      ]} />
    </>
  )
}
