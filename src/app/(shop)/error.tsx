"use client"
export default function ShopError({ reset }: { error: Error; reset: () => void }) {
  return <div className="wrap pt-10"><h1>This page did not load</h1><p className="mt-3 max-w-[55ch]">Something went wrong on our side. Your cart is safe. Try again, and contact us if it keeps happening.</p><button type="button" className="btn btn-primary mt-6" onClick={reset}>Try again</button></div>
}
