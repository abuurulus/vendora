import type { Metadata } from "next"
import Link from "next/link"
import { Empty, Status } from "@/components/ui"
import { day, money } from "@/lib/format"
import { requireUser } from "@/server/auth"
import { db } from "@/server/db"
import { getSettings } from "@/server/settings"

export const metadata: Metadata = { title: "Your returns" }
export default async function ReturnsPage() {
  const user = await requireUser("/account/returns")
  const [returns, { returns: rule }] = await Promise.all([db.returnRequest.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, include: { item: true, order: { select: { code: true } } } }), getSettings()])
  return (
    <>
      <h1 className="mb-5">Returns</h1>
      {returns.length ? (
        <table className="table"><thead><tr><th scope="col">Product</th><th scope="col">Reason</th><th scope="col">Status</th></tr></thead>
          <tbody>{returns.map((r) => <tr key={r.id}><td><span className="font-semibold text-ink">{r.item.name}</span>, {r.qty}<span className="block text-[0.9375rem]"><Link href={`/order/${r.order.code}`} className="link nums">{r.order.code}</Link>, asked {day(r.createdAt)}</span></td><td>{r.reason}{r.staffNote && <span className="block text-[0.9375rem]">Our answer: {r.staffNote}</span>}</td><td><Status value={r.status} label={r.status === "REFUNDED" ? `Refunded ${money(r.refundAmount)}` : undefined} /></td></tr>)}</tbody></table>
      ) : <Empty title="You have not returned anything"><p>To return a product, open the order and choose “Return an item”.{rule.enabled && ` You can do that for ${rule.windowDays} days after delivery.`}</p></Empty>}
    </>
  )
}
