import type { Metadata } from "next"
import { ProductGrid } from "@/components/product-card"
import { Empty } from "@/components/ui"
import { requireUser } from "@/server/auth"
import { cards } from "@/server/catalog"

export const metadata: Metadata = { title: "Saved products" }
export default async function SavedPage() {
  const user = await requireUser("/account/saved")
  const items = await cards({ wishlisted: { some: { userId: user.id } } }, [{ name: "asc" }], 100)
  return <><h1 className="mb-6">Saved products</h1>{items.length ? <ProductGrid items={items} /> : <Empty title="Nothing saved yet"><p>Choose “Save for later” on a product page to keep it here.</p></Empty>}</>
}
