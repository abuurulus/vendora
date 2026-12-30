import { Head, List } from "@/components/admin"
import { ActionForm, Dialog, Field, Submit } from "@/components/form"
import { Status } from "@/components/ui"
import { day, dayTime, fromMinor, money } from "@/lib/format"
import { requireSeller } from "@/server/auth"
import { db } from "@/server/db"
import { sellerBalance } from "@/server/sellers"
import { getSettings } from "@/server/settings"
import { askForPayout } from "../actions"

export const metadata = { title: "Balance and payouts" }
const ENTRY: Record<string, string> = { SALE: "Sale", COMMISSION: "Commission", REFUND: "Refund to the customer", PAYOUT: "Paid to you", ADJUSTMENT: "Changed by the shop" }
export default async function Balance() {
  const { seller } = await requireSeller()
  const [{ balance, requested, available }, entries, payouts, { sellers }] = await Promise.all([sellerBalance(seller.id), db.sellerEntry.findMany({ where: { sellerId: seller.id }, orderBy: { createdAt: "desc" }, take: 100 }), db.payout.findMany({ where: { sellerId: seller.id }, orderBy: { createdAt: "desc" }, take: 20 }), getSettings()])
  return (
    <>
      <Head title="Balance and payouts" intro={`Sales are added when the parcel is delivered. The smallest payout is ${money(sellers.minPayout)}.`} />
      <p className="cond text-4xl font-bold text-ink">{money(balance)}</p>{requested > 0 && <p>{money(requested)} is already on its way to you.</p>}
      <div className="mt-3">{available >= sellers.minPayout && available > 0 && <Dialog trigger="Ask for a payout" title="Ask for a payout" className="btn-primary"><ActionForm action={askForPayout} success="We received your request" className="space-y-4"><Field name="amount" label="Amount in taka" required inputMode="decimal" defaultValue={fromMinor(available)} /><Submit busy="Sending">Ask for it</Submit></ActionForm></Dialog>}</div>
      <div className="mt-10 grid items-start gap-10 xl:grid-cols-2">
        <section><h2 className="mb-1 text-xl">Money in and out</h2><List rows={entries} empty="No sales yet." columns={[{ label: "When", cell: (e) => dayTime(e.createdAt) }, { label: "What", cell: (e) => <>{ENTRY[e.type] ?? e.type}{e.note && <span className="block text-sm">{e.note}</span>}</> }, { label: "Order", cell: (e) => e.orderCode }, { label: "Amount", num: true, cell: (e) => <span className="text-ink">{money(e.amount)}</span> }]} /></section>
        <section><h2 className="mb-1 text-xl">Payouts</h2><List rows={payouts} empty="No payouts yet." columns={[{ label: "Asked on", cell: (p) => day(p.createdAt) }, { label: "Amount", num: true, cell: (p) => money(p.amount) }, { label: "Status", cell: (p) => <><Status value={p.status} label={{ REQUESTED: "On its way", PAID: "Paid", REJECTED: "Declined" }[p.status]} />{p.reference && <span className="block text-sm">{p.reference}</span>}</> }]} /></section>
      </div>
    </>
  )
}
