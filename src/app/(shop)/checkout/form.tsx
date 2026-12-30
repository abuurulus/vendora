"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { ActionForm, Field, Submit, type AnyAction } from "@/components/form"
import { DISTRICTS, PAYMENT_METHODS } from "@/lib/constants"
import { cx, money, showPhone } from "@/lib/format"
import { checkout, getQuote } from "../actions"

type Saved = { id: string; label: string; name: string; phone: string; line1: string; area: string; district: string }
type Quote = { discount: number; shippingFee: number; eta: string | null; tax: number; walletUsed: number; total: number; methods: string[] }

export function CheckoutForm({ user, addresses, pickups, credit, subtotal, coupon, lines, hasTerms }: {
  user: { name: string; email: string; phone: string } | null; addresses: Saved[]; credit: number; subtotal: number; coupon: string | null; hasTerms: boolean
  pickups: { id: string; name: string; address: string; hours: string }[]; lines: { id: string; name: string; note: string; total: number }[]
}) {
  const first = addresses[0]
  const [address, setAddress] = useState<Saved | null>(first ?? null)
  const [delivery, setDelivery] = useState<"ship" | "pickup">("ship")
  const [pickup, setPickup] = useState(pickups.length === 1 ? pickups[0].id : "")
  const [district, setDistrict] = useState(first?.district ?? "")
  const [useWallet, setUseWallet] = useState(false)
  const [picked, setPicked] = useState("")
  const [answer, setAnswer] = useState<{ quote: Quote | null; problem: string; offline?: boolean }>({ quote: null, problem: "" })
  const [round, setRound] = useState(0)
  const router = useRouter()
  const ready = delivery === "ship" ? Boolean(district) : Boolean(pickup)

  useEffect(() => {
    if (!ready) return
    let current = true
    getQuote({ district: district || "Dhaka", pickupPointId: delivery === "pickup" ? pickup : "", useWallet }).then((r) => {
      if (current) setAnswer(r.ok ? { quote: r.data, problem: "" } : { quote: null, problem: r.error })
    }, () => current && setAnswer({ quote: null, problem: "The connection was lost. Check your internet.", offline: true }))
    return () => { current = false }
  }, [ready, district, delivery, pickup, useWallet, round])

  // When an order is refused, prices or stock may have changed. Show the current ones and keep what was typed.
  const place: AnyAction = async (raw) => {
    const result = await checkout(raw)
    if (!result.ok && !result.fields) {
      setRound((n) => n + 1)
      router.refresh()
    }
    return result
  }

  const quote = ready ? answer.quote : null
  const problem = ready ? answer.problem : ""
  const method = quote?.methods.includes(picked) ? picked : (quote?.methods[0] ?? "")
  const covered = quote?.total === 0
  const box = (on: boolean) => cx("flex items-start gap-3 border p-4", on ? "border-ink bg-panel" : "border-line hover:border-edge")

  return (
    <ActionForm action={place} extra={{ seen: quote?.total, method, useWallet, delivery, pickupPointId: delivery === "pickup" ? pickup : "", district: district || (delivery === "pickup" ? "Dhaka" : "") }} className="mt-6 grid items-start gap-10 lg:grid-cols-[1fr_23rem]">
      <div className="space-y-10">
        <section>
          <h2 className="mb-4">Who is it for?</h2>
          {!user && <p className="mb-4">Have an account? <Link href="/login?next=/checkout" className="link">Sign in</Link> to use your saved address. You can also order without one.</p>}
          <div key={address?.id ?? "new"} className="grid gap-4 sm:grid-cols-2">
            <Field name="name" label="Name" required autoComplete="name" defaultValue={address?.name ?? user?.name} />
            <Field name="phone" label="Mobile number" required type="tel" autoComplete="tel" placeholder="01712-345678" defaultValue={showPhone(address?.phone ?? user?.phone ?? "")} hint="The courier calls this number." />
            <Field name="email" label="Email" type="email" autoComplete="email" defaultValue={user?.email} hint="For the order confirmation." className="sm:col-span-2" />
          </div>
        </section>
        <section>
          <h2 className="mb-4">Where should it go?</h2>
          {pickups.length > 0 && (
            <fieldset className="mb-5 grid gap-3 sm:grid-cols-2"><legend className="sr-only">Delivery or collection</legend>
              <label className={box(delivery === "ship")}><input type="radio" name="how" checked={delivery === "ship"} onChange={() => setDelivery("ship")} className="mt-1" /><span><strong className="text-ink">Deliver it</strong><span className="block text-[0.9375rem]">To your home or workplace</span></span></label>
              <label className={box(delivery === "pickup")}><input type="radio" name="how" checked={delivery === "pickup"} onChange={() => setDelivery("pickup")} className="mt-1" /><span><strong className="text-ink">I will collect it</strong><span className="block text-[0.9375rem]">No delivery charge</span></span></label>
            </fieldset>
          )}
          {delivery === "ship" ? (
            <>
              {addresses.length > 0 && <div className="mb-4 max-w-md"><label htmlFor="saved" className="label">Saved address</label><select id="saved" className="input" value={address?.id ?? ""} onChange={(e) => { const next = addresses.find((a) => a.id === e.target.value) ?? null; setAddress(next); setDistrict(next?.district ?? "") }}>{addresses.map((a) => <option key={a.id} value={a.id}>{a.label}: {a.line1}, {a.area}</option>)}<option value="">A new address</option></select></div>}
              <div key={address?.id ?? "new"} className="grid gap-4 sm:grid-cols-2">
                <Field name="line1" label="House, road, landmark" required autoComplete="street-address" defaultValue={address?.line1} className="sm:col-span-2" />
                <Field name="area" label="Area or upazila" required autoComplete="address-level2" defaultValue={address?.area} />
                <Field name="district" label="District" as="select" required value={district} onChange={(e) => setDistrict((e as unknown as React.ChangeEvent<HTMLSelectElement>).target.value)} options={[{ value: "", label: "Choose" }, ...DISTRICTS.map((d) => ({ value: d, label: d }))]} />
              </div>
            </>
          ) : (
            <fieldset className="grid gap-3"><legend className="sr-only">Pickup point</legend>
              {pickups.map((p) => <label key={p.id} className={box(pickup === p.id)}><input type="radio" name="point" checked={pickup === p.id} onChange={() => setPickup(p.id)} className="mt-1" /><span><strong className="text-ink">{p.name}</strong><span className="block text-[0.9375rem]">{p.address}</span><span className="block text-[0.9375rem] text-muted">{p.hours}</span></span></label>)}
            </fieldset>
          )}
          <Field name="note" label="Note for us or the courier" as="textarea" rows={2} maxLength={500} className="mt-4" />
        </section>
        <section>
          <h2 className="mb-4">How do you want to pay?</h2>
          {credit > 0 && <label className="mb-4 flex items-center gap-3"><input type="checkbox" checked={useWallet} onChange={(e) => setUseWallet(e.target.checked)} /><span>Use my store credit first (<span className="nums">{money(credit)}</span>)</span></label>}
          {!ready ? <p className="notice">Choose {delivery === "ship" ? "your district" : "a pickup point"} to see the ways you can pay.</p>
            : covered ? <p className="notice notice-good">Your store credit covers this order.</p>
            : !quote ? <p>{problem ? "" : "Working out delivery"}</p>
            : quote.methods.length === 0 ? <p className="notice notice-bad">No payment method is available for this order. Contact us and we will help.</p>
            : (
              <fieldset className="grid gap-3"><legend className="sr-only">Payment method</legend>
                {quote.methods.map((m) => <label key={m} className={box(method === m)}><input type="radio" name="pay" checked={method === m} onChange={() => setPicked(m)} className="mt-1" /><span><strong className="text-ink">{PAYMENT_METHODS[m].label}</strong><span className="block text-[0.9375rem]">{PAYMENT_METHODS[m].hint}</span></span></label>)}
              </fieldset>
            )}
          {problem && <p className="error" role="alert">{problem}{answer.offline && <> <button type="button" className="link" onClick={() => setRound((n) => n + 1)}>Try again</button></>}</p>}
        </section>
      </div>
      <aside aria-label="Your order" className="bg-panel p-6 lg:sticky lg:top-[calc(var(--bar)+1.5rem)]">
        <h2 className="mb-3 text-xl">Your order</h2>
        <ul className="divide-y divide-line border-y border-line">{lines.map((l) => <li key={l.id} className="flex justify-between gap-4 py-2.5"><span><span className="text-ink">{l.name}</span><span className="nums block text-[0.9375rem] text-muted">{l.note}</span></span><span className="nums text-ink">{money(l.total)}</span></li>)}</ul>
        <dl className="nums mt-4 space-y-1.5 [&>div]:flex [&>div]:justify-between [&>div]:gap-4" aria-live="polite">
          <div><dt>Products</dt><dd>{money(subtotal)}</dd></div>
          {quote && quote.discount > 0 && <div><dt>Code {coupon}</dt><dd className="text-good">-{money(quote.discount)}</dd></div>}
          <div><dt>Delivery{quote?.eta && `, ${quote.eta}`}</dt><dd>{quote ? (quote.shippingFee ? money(quote.shippingFee) : "Free") : "to be added"}</dd></div>
          {quote && quote.tax > 0 && <div><dt>VAT</dt><dd>{money(quote.tax)}</dd></div>}
          {quote && quote.walletUsed > 0 && <div><dt>Store credit</dt><dd className="text-good">-{money(quote.walletUsed)}</dd></div>}
          <div className="border-t-2 border-ink pt-2 text-ink"><dt className="font-semibold">To pay</dt><dd className="cond text-[1.75rem] leading-none font-extrabold">{quote ? money(quote.total) : "…"}</dd></div>
        </dl>
        <Submit className="btn-buy mt-5 w-full" busy="Placing your order" disabled={!quote || (!covered && !method)}>{["BKASH", "SSLCOMMERZ", "TEST"].includes(method) && !covered ? "Place order and pay" : "Place order"}</Submit>
        {hasTerms && <p className="mt-3 text-[0.9375rem]">By ordering you accept our <Link href="/pages/terms" className="link" target="_blank">terms of sale</Link>.</p>}
      </aside>
    </ActionForm>
  )
}
