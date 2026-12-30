import Link from "next/link"

/** For the admin, seller and rider pages, and for addresses outside every section. The shop has its own version. */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <h1>We could not find that page</h1>
      <p className="mt-3">It may have been deleted, or the address has a typing mistake.</p>
      <p className="mt-6"><Link href="/" className="btn btn-primary">Go to the shop</Link></p>
    </div>
  )
}
