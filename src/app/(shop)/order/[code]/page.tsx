import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ActionButton, ActionForm, Dialog, Field, Submit } from "@/components/form"
import { Photo } from "@/components/product-card"
import { Live, PrintButton } from "@/components/shop"
import { Status } from "@/components/ui"
import { PAYMENT_METHODS, RETURN_REASONS, STAGES, STATUS_LABEL } from "@/lib/constants"
import { cx, day, dayTime, money, showPhone } from "@/lib/format"
import { orderAmounts, stillDue } from "@/lib/pricing"
import { currentUser } from "@/server/auth"
import { findMyOrder } from "@/server/orders"
import { getSettings } from "@/server/settings"
import { cancelMyOrder, payOrder, requestReturn, sendTransactionId } from "../../actions"

export const metadata: Metadata = { title: "Your order", robots: { index: false }, referrer: "no-referrer" }

/** What the cancel dialog promises has to match what cancelOrder() and settleCharge() really do. */
function whatComesBack(o: { paymentStatus: string; userId: string | null; walletUsed: number }): string {
  if (o.paymentStatus === "REVIEW") return o.userId ? "We are still looking for your payment. Once we find it, you get it back as store credit." : "We are still looking for your payment. Once we find it, we contact you to send it back."
  if (o.paymentStatus !== "UNPAID") return o.userId ? "You get what you paid back as store credit straight away." : "We will contact you to send your money back."
  return o.walletUsed > 0 ? "You get your store credit back straight away. Nothing else was charged." : "Nothing has been charged."
}

export default async function OrderPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ key?: string; payment?: string }> }) {
  const [{ code }, { key = "", payment }] = await Promise.all([params, searchParams])
  const [order, user, s] = await Promise.all([findMyOrder(code, key), currentUser(), getSettings()])
  if (!order) notFound()
  const ref = { code: order.code, key }
  const online = ["BKASH", "SSLCOMMERZ", "TEST"].includes(order.paymentMethod)
  const waiting = order.paymentStatus === "UNPAID" && !["CANCELLED", "RETURNED"].includes(order.status)
  const due = stillDue(order.total, order.payments)
  const isOwner = Boolean(user && order.userId === user.id)
  const canReturn = (parcel: (typeof order.shipments)[number]) => isOwner && s.returns.enabled && parcel.status === "DELIVERED" && parcel.deliveredAt && parcel.deliveredAt.getTime() > new Date().getTime() - s.returns.windowDays * 86400_000
  const heading = order.status === "CANCELLED" ? "This order was cancelled" : order.status === "RETURNED" ? "This order came back to us" : order.status === "DELIVERED" ? "Delivered" : order.status === "SHIPPED" ? "Your order is on the way" : online && waiting ? "Pay to confirm your order" : `Thank you, ${order.name.split(" ")[0]}`
  return (
    <div className="wrap pt-8">
      <Live url={`/api/live/order/${order.code}?key=${encodeURIComponent(key)}`} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1>{heading}</h1><p className="mt-2">Order <strong className="nums text-ink">{order.code}</strong>, placed {dayTime(order.createdAt)}. Keep this page: it updates by itself.</p></div>
        <PrintButton>Print</PrintButton>
      </div>

      {payment && waiting && <p className="notice notice-bad mt-6" role="alert">{payment === "cancelled" ? "You cancelled the payment. Your order is saved, and you can pay when you are ready." : "The payment did not go through, and nothing was charged for this attempt. You can try again below."}</p>}
      {waiting && online && (
        <div className="notice notice-warn mt-6 flex flex-wrap items-center justify-between gap-4 no-print">
          <p><strong className="nums text-ink">{money(order.total)}</strong> to pay with {PAYMENT_METHODS[order.paymentMethod].label}.{order.expiresAt && ` We hold the items until ${dayTime(order.expiresAt)}.`}</p>
          <ActionButton action={payOrder} input={ref} className="btn-buy">Pay {money(order.total)}</ActionButton>
        </div>
      )}
      {waiting && order.paymentMethod === "MANUAL" && (
        <div className="notice notice-warn mt-6 no-print">
          <h2 className="text-xl">Send {money(order.total)}</h2>
          <p className="mt-1 whitespace-pre-line">{s.checkout.manualInstructions}</p>
          <ActionForm action={sendTransactionId} extra={ref} success="Thank you. We will check it and confirm your order." className="mt-4 flex max-w-md items-end gap-2"><Field name="txnId" label="Transaction ID" required autoComplete="off" className="grow" /><Submit busy="Sending">Send</Submit></ActionForm>
        </div>
      )}
      {order.paymentStatus === "REVIEW" && <p className="notice notice-warn mt-6">We are checking your payment. This page changes as soon as it is confirmed.</p>}

      <div className="mt-8 grid items-start gap-10 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-8">
          {order.shipments.map((parcel, n) => {
            const at = STAGES.indexOf(parcel.status as (typeof STAGES)[number])
            return (
              <section key={parcel.id} className="border border-line">
                <header className="border-b border-line p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <h2 className="text-xl">{order.shipments.length > 1 ? `Parcel ${n + 1} of ${order.shipments.length}` : "Your parcel"}{parcel.seller && <span className="text-base font-normal text-muted"> from {parcel.seller.name}</span>}</h2>
                    {at < 0 && <Status value={parcel.status} />}
                  </div>
                  {at >= 0 && (
                    <ol className="mt-4 grid grid-cols-5 gap-1" aria-label="Progress">
                      {STAGES.map((stage, i) => <li key={stage} aria-current={i === at ? "step" : undefined} className={cx("cond border-t-6 pt-1.5 text-[0.875rem] leading-tight sm:text-base", i <= at ? "border-ink text-ink" : "border-line text-muted", i === at && "font-bold")}>{stage === "PENDING" ? "Received" : STATUS_LABEL[stage]}{i < at && <span className="sr-only"> (done)</span>}</li>)}
                    </ol>
                  )}
                  {(parcel.courier || parcel.trackingCode) && <p className="mt-3">Sent with {parcel.courier ?? "our rider"}{parcel.trackingCode && <>, tracking number <strong className="nums text-ink">{parcel.trackingCode}</strong></>}.</p>}
                </header>
                <ul className="divide-y divide-line">
                  {parcel.items.map((item) => {
                    const asked = item.returns.filter((r) => r.status !== "REJECTED").reduce((q, r) => q + r.qty, 0)
                    return (
                      <li key={item.id} className="grid grid-cols-[4rem_1fr_auto] gap-4 p-5">
                        <Photo src={item.image} sizes="64px" className="aspect-square" />
                        <div>
                          {item.product ? <Link href={`/product/${item.product.slug}`} className="font-semibold text-ink hover:underline">{item.name}</Link> : <span className="font-semibold text-ink">{item.name}</span>}
                          <p className="nums text-[0.9375rem] text-muted">{item.variantName && `${item.variantName}, `}{item.qty} x {money(item.unitPrice)}</p>
                          {item.returns.map((r) => <p key={r.id} className="text-[0.9375rem]">Return of {r.qty}: <Status value={r.status} label={{ REQUESTED: "waiting for an answer", APPROVED: "approved, send it back", REJECTED: "declined", REFUNDED: `refunded ${money(r.refundAmount)}` }[r.status]} />{r.staffNote && `. ${r.staffNote}`}</p>)}
                          {canReturn(parcel) && asked < item.qty && (
                            <div className="mt-2 no-print"><Dialog trigger="Return an item" title={`Return ${item.name}`}>
                              <ActionForm action={requestReturn} extra={{ itemId: item.id }} success="Sent. We will write to you." className="space-y-4">
                                <Field name="qty" label="How many?" as="select" required options={Array.from({ length: item.qty - asked }, (_, i) => String(i + 1))} />
                                <Field name="reason" label="Reason" as="select" required options={[{ value: "", label: "Choose" }, ...RETURN_REASONS.map((r) => ({ value: r, label: r }))]} />
                                <Field name="details" label="What is wrong?" as="textarea" required />
                                <Submit busy="Sending">Ask to return it</Submit>
                              </ActionForm>
                            </Dialog></div>
                          )}
                        </div>
                        <span className="nums font-semibold text-ink">{money(item.lineTotal)}</span>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
          {order.events.length > 0 && <section><h2 className="mb-3 text-xl">What happened so far</h2>
            <ol className="divide-y divide-line border-y border-line">{order.events.map((e) => <li key={e.id} className="grid gap-x-6 py-2.5 sm:grid-cols-[11rem_1fr]"><time className="nums text-muted">{dayTime(e.createdAt)}</time><span>{e.message}</span></li>)}</ol>
          </section>}
        </div>
        <aside className="space-y-8">
          <section className="bg-panel p-6">
            <h2 className="mb-3 text-xl">Payment</h2>
            <dl className="nums space-y-1.5 [&>div]:flex [&>div]:justify-between [&>div]:gap-4">
              {orderAmounts(order).map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount ? money(amount) : "Free"}</dd></div>)}
              {waiting && due < order.total && <div><dt>Already paid</dt><dd>{money(due - order.total)}</dd></div>}
              <div className="border-t-2 border-ink pt-2 font-bold text-ink"><dt>{waiting ? "To pay" : "Total"}</dt><dd>{money(waiting ? due : order.total)}</dd></div>
              {order.refunded > 0 && <div><dt>Refunded</dt><dd>{money(order.refunded)}</dd></div>}
            </dl>
            <p className="mt-3">{PAYMENT_METHODS[order.paymentMethod]?.label}: <Status value={order.paymentStatus} label={order.paymentStatus !== "UNPAID" ? undefined : !waiting ? "nothing to pay" : order.paymentMethod === "COD" ? "pay when it arrives" : undefined} /></p>
          </section>
          {order.channel === "WEB" && <section><h2 className="mb-2 text-xl">{order.pickupPoint ? "Collect it from" : "Deliver to"}</h2>
            <address className="not-italic">{order.name}<br />{order.pickupPoint ? <>{order.pickupPoint.name}<br />{order.pickupPoint.address}<br />{order.pickupPoint.hours}</> : <>{order.line1}<br />{order.area}, {order.district}</>}<br /><span className="nums">{showPhone(order.phone)}</span></address>
            {order.note && <p className="mt-2 text-muted">Note: {order.note}</p>}
          </section>}
          <section className="space-y-3 no-print">
            {["PENDING", "CONFIRMED"].includes(order.status) && (
              <Dialog trigger="Cancel this order" title="Cancel this order?" className="btn-bad btn-sm">
                <ActionForm action={cancelMyOrder} extra={ref} success="Your order was cancelled" className="space-y-4">
                  <p>{whatComesBack(order)}</p>
                  <Field name="reason" label="Why are you cancelling?" maxLength={200} />
                  <Submit className="btn-bad" busy="Cancelling">Cancel the order</Submit>
                </ActionForm>
              </Dialog>
            )}
            <p>Something not right? <Link href={`/contact?order=${order.code}`} className="link">Write to us about this order</Link>.</p>
            {!user && <p>Bookmark this page to come back to it, or use <Link href="/track" className="link">order tracking</Link> with your phone number.</p>}
          </section>
        </aside>
      </div>
      <p className="mt-10 hidden print:block">{s.shop.name}, {s.shop.address}. Printed {day(new Date())}.</p>
    </div>
  )
}
