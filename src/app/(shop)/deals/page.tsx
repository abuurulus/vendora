import type { Metadata } from "next"
import { dayTime } from "@/lib/format"
import { db } from "@/server/db"
import { Listing, type Search } from "../listing"

export const metadata: Metadata = { title: "Offers", description: "Products at a reduced price right now." }
export default async function DealsPage({ searchParams }: { searchParams: Search }) {
  const now = new Date()
  const deals = await db.deal.findMany({ where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } }, orderBy: { endsAt: "asc" } })
  return (
    <div className="wrap pt-8">
      <h1>Offers</h1>
      <p className="mt-2 max-w-[62ch]">{deals.length ? deals.map((d) => `${d.title} ends ${dayTime(d.endsAt)}.`).join(" ") : "There are no offers running at the moment. New ones are announced in our emails."}</p>
      {deals.length > 0 && <Listing base="/deals" fixed={{ deals: true }} searchParams={searchParams} />}
    </div>
  )
}
