import type { Metadata } from "next"
import { Empty, Pages } from "@/components/ui"
import { requireUser } from "@/server/auth"
import { db } from "@/server/db"
import { OrderTable } from "../order-table"

export const metadata: Metadata = { title: "Your orders" }
const SIZE = 20
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireUser("/account/orders")
  const page = Math.max(1, Number((await searchParams).page) || 1)
  const where = { userId: user.id }
  const [orders, total] = await Promise.all([db.order.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * SIZE, take: SIZE, include: { items: { select: { name: true } } } }), db.order.count({ where })])
  return <><h1 className="mb-5">Orders</h1>{orders.length ? <OrderTable orders={orders} /> : <Empty title="No orders yet" />}<Pages page={page} pages={Math.ceil(total / SIZE)} href={(p) => `/account/orders?page=${p}`} /></>
}
