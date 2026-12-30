import type { Metadata } from "next"
import { ActionButton } from "@/components/form"
import { NavLinks } from "@/components/nav"
import { requireUser } from "@/server/auth"
import { getSettings } from "@/server/settings"
import { logoutAction } from "../account-actions"

export const metadata: Metadata = { robots: { index: false } }
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const [user, { checkout, referral }] = await Promise.all([requireUser("/account"), getSettings()])
  const links = [
    { href: "/account", label: "Overview" }, { href: "/account/orders", label: "Orders" }, { href: "/account/returns", label: "Returns" }, { href: "/account/saved", label: "Saved products" }, { href: "/account/addresses", label: "Addresses" },
    ...(checkout.walletEnabled || referral.enabled ? [{ href: "/account/credit", label: "Store credit" }] : []), { href: "/account/messages", label: "Messages" }, { href: "/account/settings", label: "Profile and password" },
  ]
  return (
    <div className="wrap grid items-start gap-x-12 gap-y-6 pt-8 lg:grid-cols-[13rem_1fr]">
      <aside><p className="cond mb-3 text-xl font-bold">{user.name}</p><NavLinks links={links} label="Your account" exact={["/account"]} /><ActionButton action={logoutAction} className="link mt-4">Sign out</ActionButton></aside>
      <div>{children}</div>
    </div>
  )
}
