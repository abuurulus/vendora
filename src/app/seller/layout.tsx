import type { Metadata } from "next"
import { Shell } from "@/components/shell"
import { requireSeller } from "@/server/auth"
import { db } from "@/server/db"

export const metadata: Metadata = { title: { default: "Seller", template: "%s | Seller" }, robots: { index: false } }
export default async function SellerLayout({ children }: { children: React.ReactNode }) {
  const user = await requireSeller()
  const sellerId = user.seller.id
  const [parcels, questions] = await Promise.all([db.shipment.count({ where: { sellerId, status: { in: ["PENDING", "CONFIRMED"] } } }), db.question.count({ where: { answer: null, product: { sellerId } } })])
  const links = [{ href: "/seller", label: "Overview" }, { href: "/seller/orders", label: "Orders", count: parcels }, { href: "/seller/products", label: "Products" }, { href: "/seller/questions", label: "Questions", count: questions }, { href: "/seller/balance", label: "Balance and payouts" }, { href: "/seller/shop", label: "Shop details" }]
  return <Shell title={user.seller.name} home="/seller" live="/api/live/seller" links={links} person={user.name}>{children}</Shell>
}
