import Link from "next/link"
import { Head, List } from "@/components/admin"
import { Columns } from "@/components/chart"
import { Status } from "@/components/ui"
import { count, day, dayTime, money, plural } from "@/lib/format"
import { can, requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { env } from "@/server/env"
import { adminTodo, readRange, salesReport } from "@/server/reports"

export default async function Today() {
  const user = await requireStaff()
  const { from, to } = readRange({ range: "30" })
  const length = to.getTime() - from.getTime()
  const [todo, now, before, latest] = await Promise.all([
    adminTodo(), salesReport(from, to), can(user, "reports") ? salesReport(new Date(from.getTime() - length), from) : null,
    can(user, "orders") ? db.order.findMany({ orderBy: { createdAt: "desc" }, take: 8 }) : [],
  ])
  const jobs = ([
    ["orders", todo.newOrders, "/admin/orders?status=PENDING", (n) => `${plural(n, "new order")} to confirm`],
    ["orders", todo.toPack, "/admin/orders?status=CONFIRMED", (n) => `${plural(n, "parcel")} to pack`],
    ["orders", todo.toSend, "/admin/orders?status=PACKED", (n) => `${plural(n, "packed parcel")} to hand to a courier`],
    ["payments", todo.payments, "/admin/payments", (n) => `${plural(n, "payment")} to check`],
    ["payments", todo.refunds, "/admin/payments?tab=refunds", (n) => `${plural(n, "refund")} to send`],
    ["orders", todo.returns, "/admin/returns", (n) => `${plural(n, "return")} to deal with`],
    ["support", todo.inbox, "/admin/inbox", (n) => `${plural(n, "message")} to answer`],
    ["support", todo.questions, "/admin/questions", (n) => `${plural(n, "product question")} to answer`],
    ["support", todo.reviews, "/admin/reviews", (n) => `${plural(n, "review")} to read`],
    ["catalog", todo.lowStock, "/admin/inventory?low=1", (n) => `${plural(n, "product")} running out`],
    ["catalog", todo.products, "/admin/products?status=REVIEW", (n) => `${plural(n, "seller product")} to check`],
    ["sellers", todo.sellers, "/admin/sellers?status=PENDING", (n) => `${plural(n, "seller application")} to read`],
    ["payments", todo.payouts, "/admin/payouts", (n) => `${plural(n, "payout")} to pay`],
  ] as [Parameters<typeof can>[1], number, string, (n: number) => string][]).filter(([needs, n]) => n > 0 && can(user, needs))
  const last = now.days[now.days.length - 1]
  const change = before && before.figures.net > 0 ? Math.round(((now.figures.net - before.figures.net) / before.figures.net) * 100) : null

  return (
    <>
      <Head title={`Hello, ${user.name.split(" ")[0]}`} intro={can(user, "reports") ? <>Today so far: <strong className="text-ink">{money(last.sales)}</strong> from {plural(last.orders, "order")}.</> : undefined}>
        {can(user, "orders") && <Link href="/admin/pos" className="btn btn-primary btn-sm">New counter sale</Link>}
      </Head>
      {env.testPayments && <p className="notice notice-warn mb-8 max-w-3xl"><strong className="text-ink">Test payments are on.</strong> Anybody can finish an order without paying. Set PAYMENTS_TEST_MODE to 0 in .env before you open the shop.</p>}
      <div className="grid gap-x-10 gap-y-10 xl:grid-cols-[19rem_minmax(0,1fr)]">
        <section>
          <h2 className="mb-2 text-xl">Waiting for you</h2>
          {jobs.length ? <ul className="divide-y divide-line border-y border-line">{jobs.map(([, n, href, text]) => <li key={href}><Link href={href} className="block py-2.5 text-ink hover:underline">{text(n)}</Link></li>)}</ul> : <p className="border-y border-line py-4">Nothing right now. New orders and messages show up here by themselves.</p>}
        </section>
        {can(user, "reports") && (
          <section>
            <div className="flex flex-wrap items-baseline justify-between gap-x-6"><h2 className="text-xl">Sales in the last 30 days</h2><Link href="/admin/reports" className="link">Full report</Link></div>
            <p><strong className="cond text-3xl text-ink">{money(now.figures.net)}</strong> <span className="ml-2">from {plural(now.figures.orders, "order")}{change !== null && `, ${Math.abs(change)}% ${change >= 0 ? "more" : "less"} than the 30 days before`}</span></p>
            <Columns title="Sales" format={money} points={now.days.map((d) => ({ label: day(`${d.key}T06:00:00Z`).replace(/ \d{4}$/, ""), value: d.sales, note: plural(d.orders, "order") }))} />
          </section>
        )}
      </div>
      <div className="mt-12 grid items-start gap-x-10 gap-y-10 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {can(user, "orders") && (
          <section><h2 className="mb-1 text-xl">Latest orders</h2>
            <List rows={latest} empty="No orders yet." columns={[
              { label: "Order", cell: (o) => <Link className="link font-semibold" href={`/admin/orders/${o.code}`}>{o.code}</Link> }, { label: "When", cell: (o) => dayTime(o.createdAt) }, { label: "Customer", cell: (o) => o.name },
              { label: "Total", num: true, cell: (o) => money(o.total) }, { label: "Payment", cell: (o) => <Status value={o.paymentStatus} /> }, { label: "Status", cell: (o) => <Status value={o.status} /> },
            ]} />
          </section>
        )}
        {can(user, "reports") && (
          <section><h2 className="mb-1 text-xl">Selling best, 30 days</h2>
            <List rows={now.products.slice(0, 8).map((p) => ({ ...p, id: p.key }))} empty="Nothing sold in this period." columns={[{ label: "Product", cell: (p) => p.label }, { label: "Sold", num: true, cell: (p) => count(p.qty) }, { label: "Sales", num: true, cell: (p) => money(p.sales) }]} />
          </section>
        )}
      </div>
    </>
  )
}
