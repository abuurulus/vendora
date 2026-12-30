import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { currentUser } from "@/server/auth"
import { getCart } from "@/server/cart"
import { db } from "@/server/db"
import { getSettings } from "@/server/settings"
import { CheckoutForm } from "./form"

export const metadata: Metadata = { title: "Checkout", robots: { index: false } }

export default async function CheckoutPage() {
  const [cart, user, s] = await Promise.all([getCart(), currentUser(), getSettings()])
  if (!cart?.lines.length || cart.blocked || cart.subtotal < s.checkout.minOrder) redirect("/cart")
  if (!user && !s.checkout.guestCheckout) redirect("/register?next=/checkout")
  const [addresses, pickups, terms] = await Promise.all([
    user ? db.address.findMany({ where: { userId: user.id }, orderBy: { isDefault: "desc" } }) : [],
    db.pickupPoint.findMany({ where: { isActive: true } }), db.page.count({ where: { slug: "terms", isPublished: true } }),
  ])
  return (
    <div className="wrap pt-8">
      <h1>Checkout</h1>
      <CheckoutForm
        user={user && { name: user.name, email: user.email ?? "", phone: user.phone ?? "" }} credit={s.checkout.walletEnabled ? (user?.walletBalance ?? 0) : 0} subtotal={cart.subtotal} coupon={cart.coupon?.code ?? null} hasTerms={terms > 0}
        addresses={addresses.map(({ id, label, name, phone, line1, area, district }) => ({ id, label, name, phone, line1, area, district }))} pickups={pickups.map(({ id, name, address, hours }) => ({ id, name, address, hours }))}
        lines={cart.lines.map((l) => ({ id: l.id, name: l.name, note: [l.variantName, `${l.qty} x`].filter(Boolean).join(", "), total: l.lineTotal }))}
      />
    </div>
  )
}
