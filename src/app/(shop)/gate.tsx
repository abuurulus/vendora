import Link from "next/link"
import { Photo, Scene } from "@/components/photo"
import { cx, money, plural } from "@/lib/format"
import { getCart } from "@/server/cart"

const TABS = [{ href: "/login", label: "Sign in" }, { href: "/register", label: "Create an account" }]
const GOOD_FOR = ["Your address is filled in next time", "Every order and invoice in one place", "Returns without a phone call"]

/** Sign in and create an account are two sides of one page. On the way to checkout, the waiting order is shown beside it. */
export async function Gate({ at, next, children }: { at: "/login" | "/register"; next?: string; children: React.ReactNode }) {
  const cart = next === "/checkout" ? await getCart() : null
  return (
    <div className="wrap grid items-start gap-x-16 gap-y-10 pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:pt-12">
      <div>
        <nav aria-label="Sign in or create an account" className="mb-7 grid grid-cols-2 border-b-2 border-ink">
          {TABS.map((t) => <Link key={t.href} href={`${t.href}${next ? `?next=${encodeURIComponent(next)}` : ""}`} replace aria-current={t.href === at ? "page" : undefined} className={cx("cond px-3 py-3 text-center text-lg font-bold", t.href === at ? "bg-ink text-white" : "text-ink hover:bg-panel")}>{t.label}</Link>)}
        </nav>
        {children}
      </div>
      {cart?.lines.length ? (
        <section aria-labelledby="waiting" className="bg-panel p-6 lg:p-8">
          <h2 id="waiting">Your order</h2>
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {cart.lines.map((l) => (
              <li key={l.id} className="grid grid-cols-[4rem_1fr_auto] items-center gap-4 py-3">
                <Photo src={l.image} sizes="64px" className="aspect-square bg-white!" />
                <span><span className="block font-semibold text-ink">{l.name}</span><span className="nums text-muted">{[l.variantName, plural(l.qty, "piece")].filter(Boolean).join(", ")}</span></span>
                <span className="nums font-semibold text-ink">{money(l.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-baseline justify-between text-lg"><span>Products</span><strong className="cond nums text-2xl text-ink">{money(cart.subtotal)}</strong></p>
          {cart.coupon && !cart.coupon.problem && <p className="mt-1 flex justify-between"><span>Code {cart.coupon.code}</span><span className="nums font-semibold text-good">{cart.coupon.freeShipping ? "Free delivery" : `-${money(cart.coupon.discount)}`}</span></p>}
          <p className="mt-1">Delivery and payment come next.</p>
        </section>
      ) : (
        <div className="tile max-lg:hidden lg:min-h-[36rem]">
          <Scene src="/photos/parts-all.webp" sizes="700px" />
          <div className="tile-plate"><h2>What an account is good for</h2><ul className="mt-2 space-y-1">{GOOD_FOR.map((g) => <li key={g}>{g}</li>)}</ul></div>
        </div>
      )}
    </div>
  )
}
