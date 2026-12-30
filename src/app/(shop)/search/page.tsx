import type { Metadata } from "next"
import Link from "next/link"
import { Listing, type Search } from "../listing"

export const metadata: Metadata = { title: "Search", robots: { index: false } }
export default async function SearchPage({ searchParams }: { searchParams: Search }) {
  const q = String((await searchParams).q ?? "").slice(0, 100)
  return (
    <div className="wrap pt-8">
      <h1>{q ? `Results for “${q}”` : "All products"}</h1>
      <Listing base="/search" searchParams={searchParams} empty={<p>Check the spelling or use fewer words. If we should stock it, <Link href="/contact" className="link">let us know</Link>.</p>} />
    </div>
  )
}
