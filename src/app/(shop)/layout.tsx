import Link from "next/link"
import { cookies } from "next/headers"
import { Heart, ShoppingCart, User } from "lucide-react"
import { CartDrawer, Menu } from "@/components/drawers"
import { ActionButton, ActionForm, Field, Submit } from "@/components/form"
import { SearchBox } from "@/components/shop"
import { showPhone } from "@/lib/format"
import { currentUser, isStaff } from "@/server/auth"
import { getCart } from "@/server/cart"
import { categoryDrawers } from "@/server/catalog"
import { db } from "@/server/db"
import { getSettings } from "@/server/settings"
import { dismissAnnouncement, subscribe } from "./actions"

const LINKS = [{ href: "/deals", label: "Offers" }, { href: "/bulk", label: "Bulk prices" }, { href: "/blog", label: "Guides" }, { href: "/track", label: "Track an order" }, { href: "/contact", label: "Contact us" }]

export default async function ShopLayout({ children }: { children: React.ReactNode }) {
  const [{ shop }, user, cart, categories, pages, jar, free] = await Promise.all([
    getSettings(), currentUser(), getCart(), categoryDrawers(),
    db.page.findMany({ where: { isPublished: true, showInFooter: true }, orderBy: { position: "asc" }, select: { slug: true, title: true } }), cookies(),
    db.shippingZone.findFirst({ where: { isActive: true, freeOver: { not: null } }, orderBy: { position: "asc" } }),
  ])
  const announcement = shop.announcement && jar.get("vendora_seen")?.value !== shop.announcement.slice(0, 60) ? shop.announcement : null
  const items = cart?.count ?? 0
  return (
    <>
      <a href="#main" className="btn btn-primary sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50">Skip to the products</a>
      {announcement && (
        <div className="bg-ink text-white no-print">
          <div className="wrap flex items-center justify-between gap-4 py-1.5">
            <p>{announcement}</p>
            <ActionButton action={dismissAnnouncement} input={{ text: announcement }} className="link shrink-0 text-white!" label="Hide this message">Hide</ActionButton>
          </div>
        </div>
      )}
      <header className="site-header no-print">
        <div className="wrap site-bar">
          <Link href="/" className="site-name" style={{ "--letters": shop.name.length } as React.CSSProperties}>{shop.name}</Link>
          <Menu categories={categories} links={LINKS} />
          <SearchBox />
          <nav aria-label="Your account" className="site-account">
            {isStaff(user) && <Link href="/admin" className="hover:underline">Admin</Link>}
            {user?.seller?.status === "ACTIVE" && <Link href="/seller" className="hidden hover:underline sm:inline">My shop</Link>}
            {user?.role === "RIDER" && <Link href="/rider" className="hover:underline">Deliveries</Link>}
            <Link href="/account/saved" className="flex items-center gap-1.5 py-2 hover:underline"><Heart size={20} aria-hidden /><span className="max-lg:sr-only">Saved</span></Link>
            <Link href={user ? "/account" : "/login"} className="flex items-center gap-1.5 py-2 hover:underline"><User size={20} aria-hidden />{user ? "Account" : "Sign in"}</Link>
          </nav>
          <Link href="/cart" className="btn btn-primary max-md:px-3"><ShoppingCart size={20} aria-hidden /><span className="max-md:sr-only">Cart</span>{items > 0 && <span key={items} className="cart-count nums"><span className="sr-only">, </span>{items}<span className="sr-only">{items === 1 ? " item" : " items"}</span></span>}</Link>
        </div>
      </header>
      <nav aria-label="Categories" className="border-b-2 border-ink bg-white max-md:hidden no-print">
        <ul className="wrap cond flex gap-x-6 overflow-x-auto font-semibold whitespace-nowrap [scrollbar-width:none]">
          {categories.map((c) => <li key={c.slug}><Link href={`/category/${c.slug}`} className="block py-2.5 hover:underline">{c.name}</Link></li>)}
          <li className="ml-auto"><Link href="/deals" className="block py-2.5 hover:underline">Offers</Link></li>
          <li><Link href="/track" className="block py-2.5 hover:underline">Track an order</Link></li>
        </ul>
      </nav>
      <main id="main" className="grow">{children}</main>
      <CartDrawer cart={cart && { subtotal: cart.subtotal, discount: cart.coupon?.discount ?? 0, lines: cart.lines.map((l) => ({ id: l.id, name: l.name, slug: l.slug, image: l.image, qty: l.qty, total: l.lineTotal })) }} free={free && !cart?.coupon?.freeShipping ? { zone: free.name, over: free.freeOver! } : null} />
      <footer className="mt-20 bg-[#1c1c1c] text-[#e4e4e4] no-print [&_a:hover]:underline">
        <div className="wrap grid grid-cols-2 gap-x-6 gap-y-10 py-12 lg:grid-cols-[1.3fr_1fr_1fr_1.4fr]">
          <div className="max-sm:col-span-2">
            <p className="text-2xl font-extrabold text-white [font-stretch:78%]">{shop.name}</p>
            <address className="mt-3 space-y-1 not-italic">
              {shop.address && <p className="max-w-[30ch]">{shop.address}</p>}
              {shop.hours && <p>{shop.hours}</p>}
              {shop.supportPhone && <p><a href={`tel:${shop.supportPhone.replace(/[^\d+]/g, "")}`}>{shop.supportPhone}</a></p>}
              {shop.supportEmail && <p><a href={`mailto:${shop.supportEmail}`}>{shop.supportEmail}</a></p>}
              {shop.whatsappNumber && <p><a href={`https://wa.me/${shop.whatsappNumber}`} rel="noopener">WhatsApp {showPhone(shop.whatsappNumber)}</a></p>}
            </address>
          </div>
          <div>
            <h2 className="text-lg text-white">Help</h2>
            <ul className="mt-3 space-y-1.5">
              {pages.map((p) => <li key={p.slug}><Link href={`/pages/${p.slug}`}>{p.title}</Link></li>)}
              <li><Link href="/contact">Contact us</Link></li>
            </ul>
          </div>
          <div>
            <h2 className="text-lg text-white">More</h2>
            <ul className="mt-3 space-y-1.5">
              <li><Link href="/bulk">Bulk prices</Link></li>
              <li><Link href="/blog">Guides</Link></li>
              <li><Link href="/sell">Sell with us</Link></li>
              {shop.facebook && <li><a href={shop.facebook} rel="noopener">Facebook</a></li>}
              {shop.instagram && <li><a href={shop.instagram} rel="noopener">Instagram</a></li>}
              {shop.youtube && <li><a href={shop.youtube} rel="noopener">YouTube</a></li>}
            </ul>
          </div>
          <div className="max-sm:col-span-2">
            <h2 className="text-lg text-white">New stock by email</h2>
            <p className="mt-3">About one message a month. Every message has a link to stop.</p>
            <ActionForm action={subscribe} success="You are on the list" resetOnSuccess className="mt-3 [&_.error]:text-[#ffb4b4]">
              <div className="flex items-start gap-2">
                <Field name="email" type="email" label="Email address" hideLabel required placeholder="name@example.com" autoComplete="email" className="grow" />
                <Submit className="btn-buy" busy="Adding">Sign up</Submit>
              </div>
            </ActionForm>
          </div>
        </div>
      </footer>
    </>
  )
}
