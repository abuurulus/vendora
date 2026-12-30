import type { Metadata } from "next"
import type { NavLink } from "@/components/nav"
import { Shell } from "@/components/shell"
import { can, requireStaff, type Needs } from "@/server/auth"
import { adminTodo } from "@/server/reports"
import { getSettings } from "@/server/settings"

export const metadata: Metadata = { title: { default: "Admin", template: "%s | Admin" }, robots: { index: false } }

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const [user, todo, { shop }] = await Promise.all([requireStaff(), adminTodo(), getSettings()])
  const menu: [string, (NavLink & { needs: Needs })[]][] = [
    ["Orders", [
      { href: "/admin/orders", label: "Orders", needs: "orders", count: todo.newOrders }, { href: "/admin/pos", label: "Counter sale", needs: "orders" }, { href: "/admin/returns", label: "Returns", needs: "orders", count: todo.returns },
      { href: "/admin/payments", label: "Payments", needs: "payments", count: todo.payments + todo.refunds }, { href: "/admin/riders", label: "Riders", needs: "orders" },
    ]],
    ["Products", [
      { href: "/admin/products", label: "Products", needs: "catalog", count: todo.products }, { href: "/admin/inventory", label: "Stock", needs: "catalog", count: todo.lowStock }, { href: "/admin/categories", label: "Categories", needs: "catalog" }, { href: "/admin/brands", label: "Brands", needs: "catalog" },
    ]],
    ["Customers", [
      { href: "/admin/customers", label: "Customers", needs: "customers" }, { href: "/admin/inbox", label: "Inbox", needs: "support", count: todo.inbox }, { href: "/admin/questions", label: "Questions", needs: "support", count: todo.questions }, { href: "/admin/reviews", label: "Reviews", needs: "support", count: todo.reviews },
    ]],
    ["Marketing", [
      { href: "/admin/offers", label: "Offers", needs: "marketing" }, { href: "/admin/coupons", label: "Discount codes", needs: "marketing" }, { href: "/admin/banners", label: "Banners", needs: "marketing" }, { href: "/admin/campaigns", label: "Email and SMS", needs: "marketing" }, { href: "/admin/subscribers", label: "Email list", needs: "marketing" },
    ]],
    ["Sellers", [{ href: "/admin/sellers", label: "Sellers", needs: "sellers", count: todo.sellers }, { href: "/admin/payouts", label: "Payouts", needs: "payments", count: todo.payouts }]],
    ["Shop", [
      { href: "/admin/reports", label: "Reports", needs: "reports" }, { href: "/admin/pages", label: "Pages", needs: "content" }, { href: "/admin/guides", label: "Guides", needs: "content" }, { href: "/admin/zones", label: "Delivery prices", needs: "settings" }, { href: "/admin/pickup-points", label: "Pickup points", needs: "settings" },
      { href: "/admin/settings", label: "Settings", needs: "settings" }, { href: "/admin/staff", label: "Staff", needs: "admin" }, { href: "/admin/roles", label: "Staff roles", needs: "admin" }, { href: "/admin/activity", label: "Activity", needs: "settings" },
    ]],
  ]
  const links = [{ href: "/admin", label: "Today" }, ...menu.flatMap(([heading, items]) => { const mine = items.filter((i) => can(user, i.needs)); return mine.length ? [{ heading }, ...mine] : [] })]
  const finder = <form action="/admin/find" className="order-last flex w-full max-w-md lg:order-none"><input type="search" name="q" placeholder="Order, phone number, customer or product" aria-label="Find an order, customer or product" className="input min-h-10 rounded-r-none border-ink" /><button className="btn btn-primary btn-sm rounded-l-none">Find</button></form>
  return <Shell title={`${shop.name} admin`} home="/admin" live="/api/live/staff" links={links} person={user.name} finder={finder}>{children}</Shell>
}
