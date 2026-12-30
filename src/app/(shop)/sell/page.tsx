import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { ActionForm, Field, Submit } from "@/components/form"
import { DISTRICTS } from "@/lib/constants"
import { money, percent, showPhone } from "@/lib/format"
import { currentUser } from "@/server/auth"
import { db } from "@/server/db"
import { getSettings } from "@/server/settings"
import { applyToSell } from "../account-actions"

export const metadata: Metadata = { title: "Sell with us", description: "Sell your parts, tools or kits in our shop." }
export default async function SellPage() {
  const [user, { sellers, shop }, ownRates] = await Promise.all([
    currentUser(), getSettings(),
    db.category.findMany({ where: { isActive: true, commissionBps: { not: null } }, orderBy: { position: "asc" }, select: { id: true, name: true, commissionBps: true } }),
  ])
  if (user?.seller?.status === "ACTIVE") redirect("/seller")
  return (
    <div className="wrap grid gap-10 pt-8 lg:grid-cols-[1fr_1.2fr]">
      <div>
        <h1>Sell with us</h1>
        <p className="mt-3 max-w-[50ch]">You keep the stock and pack the orders. We bring the customers, take the payment and pay you out.</p>
        <dl className="mt-6 divide-y divide-line border-y border-line [&>div]:flex [&>div]:justify-between [&>div]:gap-6 [&>div]:py-3 [&_dd]:text-right [&_dd]:font-semibold [&_dd]:text-ink">
          <div><dt>Commission on each sale</dt><dd className="nums">{percent(sellers.commissionBps)}</dd></div>
          {ownRates.map((c) => <div key={c.id}><dt>In {c.name}</dt><dd className="nums">{percent(c.commissionBps!)}</dd></div>)}
          <div><dt>Monthly fee</dt><dd>None</dd></div>
          <div><dt>You earn when</dt><dd>the parcel is delivered</dd></div>
          <div><dt>Smallest payout</dt><dd className="nums">{money(sellers.minPayout)}</dd></div>
        </dl>
      </div>
      <div>
        {!sellers.applicationsOpen ? <p className="notice">We are not taking new sellers at the moment.</p>
          : !user ? <div className="notice"><h2 className="text-xl">First, sign in</h2><p className="mt-1">Your shop is linked to your {shop.name} account.</p><p className="mt-4 flex gap-3"><Link href="/login?next=/sell" className="btn btn-primary">Sign in</Link><Link href="/register?next=/sell" className="btn btn-line">Create an account</Link></p></div>
          : user.seller?.status === "PENDING" ? <p className="notice notice-warn">We have your application for {user.seller.name} and are looking at it. You get a message as soon as it is decided.</p>
          : user.seller?.status === "SUSPENDED" ? <p className="notice notice-bad">Your shop is paused. Contact us to talk about it.</p>
          : (
            <ActionForm action={applyToSell} success="Thank you. We will look at it and get back to you." className="space-y-4">
              <h2>Tell us about your shop</h2>
              {user.seller?.status === "REJECTED" && <p className="notice notice-bad">Your last application was declined. You can change it and send it again.</p>}
              <Field name="name" label="Shop name" required maxLength={60} />
              <Field name="about" label="What do you sell?" as="textarea" required maxLength={600} />
              <div className="grid gap-4 sm:grid-cols-2"><Field name="phone" label="Mobile number" type="tel" required defaultValue={user.phone ? showPhone(user.phone) : ""} /><Field name="tradeLicense" label="Trade licence number" /></div>
              <Field name="address" label="Where do parcels leave from?" required />
              <div className="grid gap-4 sm:grid-cols-2"><Field name="district" label="District" as="select" required options={[{ value: "", label: "Choose" }, ...DISTRICTS.map((d) => ({ value: d, label: d }))]} /><Field name="payoutMethod" label="Pay me by" as="select" required options={[{ value: "BKASH", label: "bKash" }, { value: "NAGAD", label: "Nagad" }, { value: "BANK", label: "Bank transfer" }]} /></div>
              <Field name="payoutAccount" label="Account for payouts" required hint="For a bank, include the bank, branch and account name." />
              <Submit busy="Sending">Send application</Submit>
            </ActionForm>
          )}
      </div>
    </div>
  )
}
