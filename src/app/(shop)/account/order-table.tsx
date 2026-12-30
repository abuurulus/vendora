import Link from "next/link"
import { Status } from "@/components/ui"
import { day, money } from "@/lib/format"

export function OrderTable({ orders }: { orders: { id: string; code: string; createdAt: Date; status: string; total: number; walletUsed: number; items: { name: string }[] }[] }) {
  return (
    <table className="table">
      <thead><tr><th scope="col">Order</th><th scope="col" className="hidden sm:table-cell">Products</th><th scope="col">Status</th><th scope="col" className="num">Total</th></tr></thead>
      <tbody>
        {orders.map((o) => (
          <tr key={o.id}>
            <td><Link href={`/order/${o.code}`} className="link nums font-semibold">{o.code}</Link><span className="block text-[0.9375rem] text-muted">{day(o.createdAt)}</span></td>
            <td className="hidden sm:table-cell">{o.items[0]?.name}{o.items.length > 1 && ` and ${o.items.length - 1} more`}</td>
            <td><Status value={o.status} /></td>
            <td className="num">{money(o.total + o.walletUsed)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
