import type { Metadata } from "next"
import Link from "next/link"
import { ActionButton, ActionForm, Field, Submit } from "@/components/form"
import { Photo } from "@/components/photo"
import { ProductGrid } from "@/components/product-card"
import { CartQty } from "@/components/shop"
import { Empty } from "@/components/ui"
import { money } from "@/lib/format"
import { getCart } from "@/server/cart"
import { mostOrdered } from "@/server/catalog"
import { db } from "@/server/db"
import { getSettings } from "@/server/settings"
import { applyCoupon, removeCoupon } from "../actions"

export const metadata: Metadata = { title: "Cart", robots: { index: false } }

export default async function CartPage() {
  const [cart, { checkout }, zones] = await Promise.all([getCart(), getSettings(), db.shippingZone.findMany({ where: { isActive: true }, orderBy: { position: "asc" } })])
  if (!cart?.lines.length) {
    const popular = await mostOrdered(4)
    return (
      <div className="wrap pt-8">
        <h1>Cart</h1>
        <div className="mt-6"><Empty title="Your cart is empty"><p>{popular.length > 0 ? "Pick something below, or use" : "Use"} the search at the top.</p></Empty></div>
        {popular.length > 0 && <><h2 className="mt-12 mb-6">What people order most</h2><ProductGrid items={popular} wide /></>}
      </div>
    )
  }
  const goods = cart.subtotal - (cart.coupon?.discount ?? 0)
  const sellers = new Set(cart.lines.map((l) => l.sellerName))
  const tooSmall = cart.subtotal < checkout.minOrder
  return (
    <div className="wrap pt-8">
      <h1>Cart</h1>
      <div className="mt-6 grid items-start gap-10 lg:grid-cols-[1fr_22rem]">
        <ul className="divide-y divide-line border-y-2 border-t-ink border-b-line">
          {cart.lines.map((l) => (
            <li key={l.id} className="grid grid-cols-[5rem_1fr] gap-4 py-5 sm:grid-cols-[6.5rem_1fr_auto]">
              <Photo src={l.image} sizes="104px" className="aspect-square" />
              <div>
                <h2 className="text-lg"><Link href={`/product/${l.slug}`} className="hover:underline">{l.name}</Link></h2>
                <p className="text-[0.9375rem] text-muted">{l.variantName && `${l.variantName}, `}<span className="nums">{money(l.unitPrice)} each</span>{l.sellerName && `, sold by ${l.sellerName}`}</p>
                {l.problem && <p className="error" role="alert">{l.problem}</p>}
                {l.nextBreak && !l.problem && <p className="nums mt-1 text-[0.9375rem]">Take {l.nextBreak.minQty - l.qty} more and pay {money(l.nextBreak.price)} each.</p>}
                <div className="mt-3"><CartQty productId={l.productId} variantId={l.variantId} qty={l.qty} min={l.minQty} max={l.available} name={l.name} /></div>
              </div>
              <p className="cond nums col-start-2 text-xl font-bold sm:col-start-3 sm:text-right">{money(l.lineTotal)}</p>
            </li>
          ))}
        </ul>
        <aside aria-label="Summary" className="bg-panel p-6">
          <dl className="nums space-y-2 [&>div]:flex [&>div]:justify-between [&>div]:gap-4">
            <div><dt>Products</dt><dd className="text-ink">{money(cart.subtotal)}</dd></div>
            {cart.coupon && !cart.coupon.problem && <div><dt>Code {cart.coupon.code}</dt><dd className="text-good">{cart.coupon.freeShipping ? "Free delivery" : `-${money(cart.coupon.discount)}`}</dd></div>}
            <div><dt>Delivery</dt><dd>added at checkout</dd></div>
          </dl>
          {zones.some((z) => z.freeOver != null) && !cart.coupon?.freeShipping && (
            <ul className="mt-4 space-y-1 border-t border-line pt-4 text-[0.9375rem]">
              {zones.filter((z) => z.freeOver != null).map((z) => <li key={z.id} className="nums">{goods >= z.freeOver! ? <><strong className="text-good">Free delivery</strong> to {z.name}</> : <>{money(z.freeOver! - goods)} more for free delivery to {z.name}</>}</li>)}
            </ul>
          )}
          {cart.coupon ? (
            <div className="mt-4 border-t border-line pt-4">{cart.coupon.problem && <p className="error mb-2">{cart.coupon.code}: {cart.coupon.problem}</p>}<ActionButton action={removeCoupon} className="link">Remove code {cart.coupon.code}</ActionButton></div>
          ) : (
            <details className="mt-4 border-t border-line pt-4"><summary className="font-semibold text-ink">I have a discount code</summary>
              <ActionForm action={applyCoupon} success="Code applied" className="mt-3 flex items-start gap-2"><Field name="code" label="Discount code" hideLabel required autoComplete="off" className="grow" /><Submit className="btn-line" busy="Checking">Apply</Submit></ActionForm>
            </details>
          )}
          {sellers.size > 1 && <p className="mt-4 border-t border-line pt-4 text-[0.9375rem]">Your order will arrive in {sellers.size} parcels, because the items come from different sellers. You pay for delivery once.</p>}
          {cart.blocked || tooSmall
            ? <p className="notice notice-warn mt-5">{cart.blocked ? "Fix the items marked in red to continue." : `The smallest order is ${money(checkout.minOrder)}.`}</p>
            : <Link href="/checkout" className="btn btn-buy btn-lg mt-5 w-full">Go to checkout</Link>}
        </aside>
      </div>
    </div>
  )
}
