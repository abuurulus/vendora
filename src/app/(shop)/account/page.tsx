import type { Metadata } from "next"
import Link from "next/link"
import { Empty } from "@/components/ui"
import { money } from "@/lib/format"
import { requireUser } from "@/server/auth"
import { db } from "@/server/db"
import { OrderTable } from "./order-table"

export const metadata: Metadata = { title: "Your account" }
export default async function AccountPage() {
  const user = await requireUser("/account")
  const orders = await db.order.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 5, include: { items: { select: { name: true } } } })
  return (
    <>
      <h1>Hello, {user.name.split(" ")[0]}</h1>
      {user.walletBalance > 0 && <p className="notice notice-good mt-5">You have <strong className="nums text-ink">{money(user.walletBalance)}</strong> in store credit. Use it at checkout.</p>}
      <h2 className="mt-8 mb-3">Latest orders</h2>
      {orders.length ? <><OrderTable orders={orders} /><p className="mt-4"><Link href="/account/orders" className="link">All orders</Link></p></> : <Empty title="No orders yet"><p>When you order something, you can follow it here.</p><Link href="/" className="btn btn-primary mt-4">Go to the shop</Link></Empty>}
    </>
  )
}
