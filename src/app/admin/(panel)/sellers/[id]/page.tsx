import Link from "next/link"
import { notFound } from "next/navigation"
import { decideSeller } from "@/app/admin/order-actions"
import { adjustSellerBalance, saveSellerTerms } from "@/app/admin/people-actions"
import { Facts, Head, List, Panel } from "@/components/admin"
import { ActionButton, ActionForm, Dialog, Field, Submit } from "@/components/form"
import { Crumbs, Status } from "@/components/ui"
import { count, day, dayTime, money, payoutTo, showPhone } from "@/lib/format"
import { can, requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { sellerBalance } from "@/server/sellers"

export const metadata = { title: "Seller" }
const ENTRY: Record<string, string> = { SALE: "Sale", COMMISSION: "Commission", REFUND: "Refund", PAYOUT: "Payout", ADJUSTMENT: "Adjustment" }
export default async function Seller({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("sellers")
  const { id } = await params
  const s = await db.seller.findUnique({ where: { id }, include: { user: { select: { id: true, name: true, email: true } }, products: { orderBy: { soldCount: "desc" }, take: 50 }, entries: { orderBy: { createdAt: "desc" }, take: 30 } } })
  if (!s) notFound()
  const { balance, requested } = await sellerBalance(s.id)
  return (
    <>
      <Crumbs items={[{ label: "Sellers", href: "/admin/sellers" }, { label: s.name }]} />
      <div className="mt-2"><Head title={s.name} intro={<Status value={s.status} label={{ PENDING: "Applied, waiting for your answer", ACTIVE: "Selling", SUSPENDED: "Suspended, products are hidden", REJECTED: "Declined" }[s.status]} />}>
        {s.status !== "ACTIVE" && <ActionButton action={decideSeller} input={{ id: s.id, status: "ACTIVE" }} className="btn-primary btn-sm" success="The seller was told">{s.status === "PENDING" ? "Approve" : "Allow selling again"}</ActionButton>}
        {s.status === "PENDING" && <ActionButton action={decideSeller} input={{ id: s.id, status: "REJECTED" }} success="Declined" confirm={`Decline ${s.name}?`}>Decline</ActionButton>}
        {s.status === "ACTIVE" && <><Link href={`/shop/${s.slug}`} className="btn btn-line btn-sm">See the shop</Link><ActionButton action={decideSeller} input={{ id: s.id, status: "SUSPENDED" }} className="btn-bad btn-sm" success="Suspended" confirm={`Suspend ${s.name}? All of their products disappear from the shop.`}>Suspend</ActionButton></>}
      </Head></div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-8">
          {s.about && <p className="max-w-prose">{s.about}</p>}
          <section><h2 className="mb-1 text-xl">Products</h2><List rows={s.products} empty="No products yet." columns={[{ label: "Product", cell: (p) => <Link className="link" href={`/admin/products/${p.id}`}>{p.name}</Link> }, { label: "Price", num: true, cell: (p) => money(p.price) }, { label: "Stock", num: true, cell: (p) => count(p.stock) }, { label: "Sold", num: true, cell: (p) => count(p.soldCount) }, { label: "Status", cell: (p) => <Status value={p.status} label={{ ACTIVE: "On sale", REVIEW: "To check" }[p.status]} /> }]} /></section>
          <section><h2 className="mb-1 text-xl">Money</h2><List rows={s.entries} empty="No sales yet." columns={[{ label: "When", cell: (e) => dayTime(e.createdAt) }, { label: "What", cell: (e) => ENTRY[e.type] ?? e.type }, { label: "Order", cell: (e) => e.orderCode && <Link className="link" href={`/admin/orders/${e.orderCode}`}>{e.orderCode}</Link> }, { label: "Note", long: true, cell: (e) => e.note }, { label: "Amount", num: true, cell: (e) => <span className="text-ink">{money(e.amount)}</span> }]} /></section>
        </div>
        <aside className="space-y-6">
          <Panel title="Balance"><p className="cond text-3xl font-bold text-ink">{money(balance)}</p>{requested > 0 && <p>{money(requested)} of it is <Link href="/admin/payouts" className="link">waiting to be paid</Link>.</p>}
            {can(user, "payments") && <div className="mt-3"><Dialog trigger="Adjust balance" title={`Balance of ${s.name}`}><ActionForm action={adjustSellerBalance} extra={{ id: s.id }} success="Saved" className="space-y-4"><Field as="select" name="how" label="Do this" options={[{ value: "ADD", label: "Add money" }, { value: "TAKE", label: "Take money off" }]} /><Field name="amount" label="Amount in taka" required inputMode="decimal" /><Field name="note" label="Reason" required hint="The seller sees this." /><Submit>Save</Submit></ActionForm></Dialog></div>}
          </Panel>
          <Panel title="Details"><Facts items={[["Owner", <Link key="o" className="link" href={`/admin/customers/${s.user.id}`}>{s.user.name}</Link>], ["Phone", showPhone(s.phone)], ["Email", s.email ?? s.user.email], ["Address", `${s.address}, ${s.district}`], ["Trade licence", s.tradeLicense ?? "Not given"], ["Payout to", s.payoutAccount ? payoutTo(s.payoutMethod, s.payoutAccount) : "Not set"], ["Approved", s.approvedAt && day(s.approvedAt)]]} /></Panel>
          <Panel title="Commission"><ActionForm action={saveSellerTerms} extra={{ id: s.id }} success="Saved" className="space-y-3"><Field name="commissionBps" label="Commission, %" inputMode="decimal" defaultValue={s.commissionBps == null ? "" : String(s.commissionBps / 100)} hint="Leave empty for the normal rate. Applies to new orders only." /><Submit className="btn-line btn-sm">Save</Submit></ActionForm></Panel>
        </aside>
      </div>
    </>
  )
}
