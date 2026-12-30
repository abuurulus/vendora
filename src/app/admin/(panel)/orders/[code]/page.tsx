import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { addOrderNote, approvePayment, cancelWholeOrder, editDelivery, moveParcel, recordPayment, rejectPayment, settleRefund } from "@/app/admin/order-actions"
import { Facts, Head, Panel } from "@/components/admin"
import { ActionButton, ActionForm, Dialog, Field, Submit } from "@/components/form"
import { Photo } from "@/components/product-card"
import { Live } from "@/components/shop"
import { Crumbs, Status } from "@/components/ui"
import { DISTRICTS, PAYMENT_METHODS, STATUS_LABEL } from "@/lib/constants"
import { dayTime, money, plural, showPhone } from "@/lib/format"
import { nextStatuses, toCollect } from "@/lib/order-status"
import { orderAmounts, stillDue } from "@/lib/pricing"
import { can, requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { getSettings } from "@/server/settings"

type Props = { params: Promise<{ code: string }> }
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await params).code })
const DO: Record<string, string> = { CONFIRMED: "Confirm", PACKED: "Mark as packed", SHIPPED: "Hand to courier", DELIVERED: "Mark as delivered", CANCELLED: "Cancel", RETURNED: "It came back" }
const COURIERS = ["Pathao", "Steadfast", "RedX", "Paperfly", "Sundarban", "eCourier", "Own rider"]

export default async function OrderPage({ params }: Props) {
  const user = await requireStaff("orders")
  const { code } = await params
  const order = await db.order.findUnique({
    where: { code },
    include: {
      shipments: { include: { items: true, seller: { select: { id: true, name: true } }, rider: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
      events: { orderBy: { createdAt: "desc" } }, payments: { orderBy: { createdAt: "asc" } }, returns: { include: { item: true } }, pickupPoint: true,
    },
  })
  if (!order) notFound()
  const [riders, history, { shop }] = await Promise.all([
    db.user.findMany({ where: { role: "RIDER", isSuspended: false }, select: { id: true, name: true } }),
    order.phone ? db.order.groupBy({ by: ["status"], where: { phone: order.phone, id: { not: order.id } }, _count: true }) : [], getSettings(),
  ])
  const past = history.reduce((n, g) => n + g._count, 0)
  const failed = history.filter((g) => ["CANCELLED", "RETURNED"].includes(g.status)).reduce((n, g) => n + g._count, 0)
  const money$ = can(user, "payments")
  const due = stillDue(order.total, order.payments)
  const started = order.shipments.some((p) => ["SHIPPED", "DELIVERED"].includes(p.status))
  const cancellable = !started && order.shipments.some((p) => nextStatuses(p.status).includes("CANCELLED"))
  const hello = encodeURIComponent(`Hello ${order.name}, this is ${shop.name} about your order ${order.code}. `)

  return (
    <>
      <Live url={`/api/live/order/${order.code}`} />
      <Crumbs items={[{ label: "Orders", href: "/admin/orders" }, { label: order.code }]} />
      <div className="mt-2"><Head title={order.code} intro={<>{dayTime(order.createdAt)}, {order.channel === "POS" ? "sold at the counter" : "ordered on the website"}. <Status value={order.status} />, <Status value={order.paymentStatus} />.</>}>
        <a href={`/admin/print?type=invoice&ids=${order.id}`} target="_blank" className="btn btn-line btn-sm">Print invoice</a>
        {order.channel === "WEB" ? <a href={`/admin/print?type=label&ids=${order.id}`} target="_blank" className="btn btn-line btn-sm">Print label</a> : <a href={`/admin/print?type=receipt&ids=${order.id}`} target="_blank" className="btn btn-line btn-sm">Print receipt</a>}
        {cancellable && <Dialog trigger="Cancel order" title={`Cancel ${order.code}`} className="btn-bad btn-sm"><ActionForm action={cancelWholeOrder} extra={{ id: order.id }} success="Order cancelled" className="space-y-4"><p>The items go back into stock{["PAID", "PARTLY_REFUNDED"].includes(order.paymentStatus) ? " and the customer is refunded" : ""}. The customer sees the reason.</p><Field name="reason" label="Reason" required /><Submit className="btn-bad" busy="Cancelling">Cancel the order</Submit></ActionForm></Dialog>}
      </Head></div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {order.note && <p className="notice notice-warn"><strong>Customer’s note:</strong> {order.note}</p>}
          {order.shipments.map((p, i) => (
            <section key={p.id} className="border border-line">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
                <h2 className="text-lg">{order.shipments.length > 1 ? `Parcel ${i + 1} of ${order.shipments.length}` : order.channel === "POS" ? "Items" : "Parcel"}{p.seller && <span className="font-normal"> from <Link className="link" href={`/admin/sellers/${p.seller.id}`}>{p.seller.name}</Link></span>}</h2>
                <Status value={p.status} />
              </div>
              <ul className="divide-y divide-line px-5">
                {p.items.map((item) => (
                  <li key={item.id} className="flex items-start gap-4 py-3">
                    <Photo src={item.image} sizes="48px" className="size-12 shrink-0" />
                    <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4"><span className="min-w-0 max-sm:w-full sm:flex-1">{item.productId ? <Link className="font-semibold text-ink hover:underline" href={`/admin/products/${item.productId}`}>{item.name}</Link> : <strong className="text-ink">{item.name}</strong>}<span className="block text-[0.9375rem]">{[item.variantName, item.sku].filter(Boolean).join(", ")}{item.returnedQty > 0 && `, ${item.returnedQty} returned`}</span></span>
                    <span className="nums">{item.qty} x {money(item.unitPrice)}</span><span className="nums w-24 text-right font-semibold text-ink">{money(item.lineTotal)}</span></span>
                  </li>
                ))}
              </ul>
              {(p.courier || p.trackingCode || p.rider || nextStatuses(p.status).length > 0) && (
                <div className="flex flex-wrap items-center gap-2 border-t border-line bg-panel px-5 py-3">
                  {(p.courier || p.trackingCode || p.rider) && <p className="mr-auto">{[p.courier, p.trackingCode, p.rider && `With rider ${p.rider.name}`].filter(Boolean).join(", ")}</p>}
                  {nextStatuses(p.status).map((to, n) => to === "SHIPPED" ? (
                    <Dialog key={to} trigger={DO[to]} title="Hand to courier" className={n === 0 ? "btn-primary btn-sm" : "btn-line btn-sm"}>
                      <ActionForm action={moveParcel} extra={{ id: p.id, to }} success="Parcel is on its way" className="space-y-4">
                        <Field name="courier" label="Courier" list="couriers" defaultValue={p.courier ?? ""} /><datalist id="couriers">{COURIERS.map((c) => <option key={c} value={c} />)}</datalist>
                        <Field name="trackingCode" label="Tracking number" defaultValue={p.trackingCode ?? ""} hint="The customer sees this." />
                        {riders.length > 0 && <Field as="select" name="riderId" label="Our own rider" defaultValue={p.riderId ?? ""} options={[{ value: "", label: "Nobody, a courier takes it" }, ...riders.map((r) => ({ value: r.id, label: r.name }))]} />}
                        {toCollect(order, p) > 0 && <p>To collect on delivery: <strong className="text-ink">{money(toCollect(order, p))}</strong></p>}
                        <Submit>Mark as on the way</Submit>
                      </ActionForm>
                    </Dialog>
                  ) : ["CANCELLED", "RETURNED"].includes(to) ? (
                    (order.shipments.length > 1 || to === "RETURNED") && <Dialog key={to} trigger={DO[to]} title={to === "RETURNED" ? "The parcel came back" : "Cancel this parcel"} className="btn-line btn-sm"><ActionForm action={moveParcel} extra={{ id: p.id, to }} success="Saved" className="space-y-4"><p>The items go back into stock and the order total is lowered by {money(p.amount + p.walletAmount)}.</p><Field name="reason" label="Reason" hint="The customer sees this." /><Submit className="btn-bad">{DO[to]}</Submit></ActionForm></Dialog>
                  ) : <ActionButton key={to} action={moveParcel} input={{ id: p.id, to }} className={n === 0 ? "btn-primary btn-sm" : "btn-line btn-sm"} success={STATUS_LABEL[to]}>{DO[to]}</ActionButton>)}
                </div>
              )}
            </section>
          ))}
          {order.returns.length > 0 && <Panel title="Returns"><ul className="space-y-1.5">{order.returns.map((r) => <li key={r.id}><Link className="link" href="/admin/returns">{r.qty} x {r.item.name}</Link>: {r.reason.toLowerCase()}, <Status value={r.status} /></li>)}</ul></Panel>}
          <Panel title="History">
            <ActionForm action={addOrderNote} extra={{ id: order.id }} success="Note added" resetOnSuccess className="mb-5 flex flex-wrap items-end gap-2"><Field name="body" label="Note for colleagues" required className="min-w-64 flex-1" placeholder="Only staff can read this" /><Submit className="btn-line">Add note</Submit></ActionForm>
            <ul className="divide-y divide-line border-t border-line">{order.events.map((e) => <li key={e.id} className="grid gap-x-5 py-2 sm:grid-cols-[9.5rem_1fr]"><span className="text-muted">{dayTime(e.createdAt)}</span><span><span className="text-ink">{e.message}</span>{e.actorName && `, ${e.actorName}`}{!e.isPublic && <span className="text-muted"> (staff only)</span>}</span></li>)}</ul>
          </Panel>
        </div>
        <aside className="space-y-6">
          <Panel title="Customer">
            <p className="font-semibold text-ink">{order.userId ? <Link className="link" href={`/admin/customers/${order.userId}`}>{order.name}</Link> : order.name}</p>
            {order.phone && <p><a className="link" href={`tel:+${order.phone}`}>{showPhone(order.phone)}</a>, <a className="link" href={`https://wa.me/${order.phone}?text=${hello}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></p>}
            {order.email && <p><a className="link" href={`mailto:${order.email}`}>{order.email}</a></p>}
            {order.channel === "WEB" && <p className="mt-2">{order.pickupPoint ? <>Collects at {order.pickupPoint.name}, {order.pickupPoint.address}</> : <>{order.line1}<br />{order.area}, {order.district}</>}</p>}
            {order.phone && <p className={failed > 0 && failed >= past / 2 ? "mt-2 font-semibold text-bad" : "mt-2"}>{past ? `${plural(past, "other order")} from this number${failed ? `, ${failed} of them cancelled or returned` : ""}.` : "First order from this number."}</p>}
            {order.channel === "WEB" && !started && order.status !== "CANCELLED" && (
              <div className="mt-3"><Dialog trigger="Change delivery details" title="Delivery details"><ActionForm action={editDelivery} extra={{ id: order.id }} success="Saved" className="space-y-4"><Field name="name" label="Name" required defaultValue={order.name} /><Field name="phone" label="Mobile number" required defaultValue={showPhone(order.phone)} /><Field name="line1" label="House, road, landmark" required defaultValue={order.line1} /><Field name="area" label="Area or upazila" required defaultValue={order.area} /><Field as="select" name="district" label="District" defaultValue={order.district} options={DISTRICTS} hint="The delivery price stays as it was." /><Submit>Save</Submit></ActionForm></Dialog></div>
            )}
          </Panel>
          <Panel title="Payment">
            <dl className="space-y-1.5">
              {orderAmounts(order).map(([label, amount]) => <div key={label} className="flex justify-between gap-4"><dt>{label}</dt><dd className="nums">{amount ? money(amount) : "Free"}</dd></div>)}
              <div className="flex justify-between gap-4 border-t-2 border-ink pt-1.5 font-semibold text-ink"><dt>Total</dt><dd className="nums">{money(order.total)}</dd></div>
              {due > 0 && due < order.total && <div className="flex justify-between gap-4"><dt>Still to pay</dt><dd className="nums">{money(due)}</dd></div>}
              {order.refunded > 0 && <div className="flex justify-between gap-4"><dt>Refunded</dt><dd className="nums">{money(-order.refunded)}</dd></div>}
            </dl>
            <p className="mt-3">{PAYMENT_METHODS[order.paymentMethod]?.label ?? order.paymentMethod}: <Status value={order.paymentStatus} /></p>
            {order.payments.length > 0 && <ul className="mt-3 divide-y divide-line border-t border-line">{order.payments.map((p) => (
              <li key={p.id} className="py-2.5">
                <p className="flex justify-between gap-3"><span>{p.kind === "REFUND" ? "Refund" : (PAYMENT_METHODS[p.provider]?.label ?? p.provider)}</span><span className="nums text-ink">{money(p.kind === "REFUND" ? -p.amount : p.amount)}</span></p>
                <p className="text-[0.9375rem]"><Status value={p.status} label={p.status === "REVIEW" ? (p.kind === "REFUND" ? "To be sent" : "To check") : p.status === "STARTED" ? "Not finished" : p.status === "SUCCEEDED" ? "Done" : undefined} />{p.txnId && !p.txnId.startsWith("staff-") && `, ID ${p.txnId}`}{p.detail && `, ${p.detail}`}</p>
                {p.status === "REVIEW" && money$ && (p.kind === "CHARGE"
                  ? <p className="mt-2 flex gap-2"><ActionButton action={approvePayment} input={{ id: p.id }} className="btn-primary btn-sm" success="Payment approved">It arrived</ActionButton><ActionButton action={rejectPayment} input={{ id: p.id }} success="Customer was told" confirm="Tell the customer that this payment was not found?">Not found</ActionButton></p>
                  : <div className="mt-2"><Dialog trigger="Mark as sent" title={`Refund of ${money(p.amount)}`}><ActionForm action={settleRefund} extra={{ id: p.id }} success="Refund recorded" className="space-y-4"><p>Send the money first, for example with bKash to {showPhone(order.phone)}. Then enter the reference.</p><Field name="txnId" label="Transaction ID" required /><Submit>Save</Submit></ActionForm></Dialog></div>)}
              </li>
            ))}</ul>}
            {due > 0 && money$ && <div className="mt-3"><Dialog trigger="Record a payment" title={`Record ${money(due)}`}><ActionForm action={recordPayment} extra={{ orderId: order.id }} success="Payment recorded" className="space-y-4"><p>Use this when the money reached you another way.</p><Field as="select" name="provider" label="Paid with" options={[{ value: "CASH", label: "Cash" }, { value: "BKASH", label: "bKash" }, { value: "MANUAL", label: "Nagad, Rocket or bank transfer" }, { value: "CARD", label: "Card" }]} /><Field name="txnId" label="Transaction ID" /><Submit>Record payment</Submit></ActionForm></Dialog></div>}
          </Panel>
          {order.cancelReason && <Panel title="Cancelled"><Facts items={[["Reason", order.cancelReason]]} /></Panel>}
        </aside>
      </div>
    </>
  )
}
