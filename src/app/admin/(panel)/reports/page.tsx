import Link from "next/link"
import { Head } from "@/components/admin"
import { Bar, Columns } from "@/components/chart"
import { withParams } from "@/components/ui"
import { PAYMENT_METHODS } from "@/lib/constants"
import { count, cx, day, dayKey, money, plural } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { RANGES, readRange, salesReport } from "@/server/reports"

export const metadata = { title: "Reports" }
type Group = Awaited<ReturnType<typeof salesReport>>["products"][number]

function Ranked({ title, rows, margin, qty }: { title: string; rows: Group[]; margin?: boolean; qty?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.sales))
  return (
    <section><h2 className="mb-1 text-xl">{title}</h2>
      <div className="overflow-x-auto"><table className="table"><thead><tr><th>Name</th><th className="num">{qty ? "Pieces" : "Orders"}</th><th className="num">Sales</th>{margin && <th className="num">Margin</th>}<th className="w-1/4 max-sm:hidden"><span className="sr-only">Share</span></th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key}><td className="text-ink">{r.label}</td><td className="num">{count(qty ? r.qty : r.orders)}</td><td className="num">{money(r.sales)}</td>{margin && <td className="num">{money(r.margin)}</td>}<td className="max-sm:hidden"><Bar value={r.sales} max={max} /></td></tr>)}{!rows.length && <tr><td colSpan={5}>Nothing in this period.</td></tr>}</tbody>
      </table></div>
    </section>
  )
}

export default async function Reports({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  await requireStaff("reports")
  const query = await searchParams
  const { from, to, label } = readRange(query)
  const r = await salesReport(from, to)
  const f = r.figures
  const last = new Date(to.getTime() - 1)
  const dates = `from=${dayKey(from)}&to=${dayKey(last)}`
  const lines: [string, number, string?][] = [["Products sold", f.products], ["Discounts", -f.discount], ["Delivery charges", f.delivery], ...(f.vat ? [["VAT added", f.vat] as [string, number]] : []), ["Cancelled parcels and refunds", -f.takenBack]]
  return (
    <>
      <Head title="Reports" intro={`${label}: ${day(from)}${dayKey(from) === dayKey(last) ? "" : ` to ${day(last)}`}.`}><a className="btn btn-line btn-sm" download href={`/api/export/orders?${dates}`}>Orders as CSV</a><a className="btn btn-line btn-sm" download href={`/api/export/sold?${dates}`}>Products sold as CSV</a></Head>
      <div className="mb-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line pb-3">
        <nav aria-label="Period" className="flex flex-wrap gap-1">{["1", "7", "30", "90", "month", "last"].map((k) => { const on = !query.from && (query.range ?? "30") === k; return <Link key={k} href={withParams("/admin/reports", {}, { range: k })} aria-current={on ? "page" : undefined} className={cx("btn btn-sm", on ? "btn-primary" : "btn-line")}>{RANGES[k]}</Link> })}</nav>
        <form className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2">From<input type="date" name="from" defaultValue={dayKey(from)} className="input min-h-10 w-auto" /></label><label className="flex items-center gap-2">to<input type="date" name="to" defaultValue={dayKey(last)} className="input min-h-10 w-auto" /></label><button className="btn btn-line btn-sm">Show</button></form>
      </div>
      <div className="grid gap-x-12 gap-y-10 xl:grid-cols-[21rem_minmax(0,1fr)]">
        <section>
          <h2 className="text-xl">Sales</h2><p className="cond text-4xl font-bold text-ink">{money(f.net)}</p><p>{plural(f.orders, "order")}, {plural(f.items, "piece")}{f.orders > 0 && `, ${money(Math.round(f.net / f.orders / 100) * 100)} per order`}</p>
          <dl className="mt-5 space-y-1.5 border-t border-line pt-3">{lines.map(([l, v]) => <div key={l} className="flex justify-between gap-4"><dt>{l}</dt><dd className="nums text-ink">{money(v)}</dd></div>)}<div className="flex justify-between gap-4 border-t-2 border-ink pt-1.5 font-semibold text-ink"><dt>Sales</dt><dd className="nums">{money(f.net)}</dd></div></dl>
          <h2 className="mt-8 text-xl">Margin</h2><p className="cond text-3xl font-bold text-ink">{money(f.margin)}</p><p className="text-[0.9375rem]">Product sales minus what you paid for them, discounts and the sellers’ share. Courier costs, rent and wages are not in it.{f.noCost > 0 && <strong className="text-warn"> {plural(f.noCost, "product")} without a cost price make this too high.</strong>}</p>
        </section>
        <section><h2 className="text-xl">Sales per day</h2><Columns title="Sales" format={money} points={r.days.map((d) => ({ label: day(`${d.key}T06:00:00Z`).replace(/ \d{4}$/, ""), value: Math.max(0, d.sales), note: plural(d.orders, "order") }))} /></section>
      </div>
      <div className="mt-12 grid gap-x-12 gap-y-12 xl:grid-cols-2">
        <Ranked title="Products" rows={r.products.slice(0, 15)} margin qty /><Ranked title="Categories" rows={r.categories} margin qty />
        <Ranked title="Paid with" rows={r.methods.map((m) => ({ ...m, label: PAYMENT_METHODS[m.label]?.label ?? m.label }))} /><Ranked title="Districts" rows={r.districts.slice(0, 12)} />
        <Ranked title="Where it was sold" rows={r.channels} />{r.sellers.length > 1 && <Ranked title="Sellers" rows={r.sellers} margin qty />}
      </div>
    </>
  )
}
