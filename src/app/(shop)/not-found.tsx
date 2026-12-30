import Link from "next/link"
export default function NotFound() {
  return <div className="wrap pt-10"><h1>We could not find that page</h1><p className="mt-3 max-w-[55ch]">The product may have been removed, or the address has a typo. Use the search above, or start from a category.</p><Link href="/" className="btn btn-primary mt-6">Go to the shop</Link></div>
}
