import type { Metadata } from "next"
import { Barcode } from "@/components/barcode"
import { PrintButton } from "@/components/shop"
import { PAYMENT_METHODS, PAYMENT_STATUS_LABEL } from "@/lib/constants"
import { day, dayTime, money, showPhone } from "@/lib/format"
import { toCollect } from "@/lib/order-status"
import { orderAmounts } from "@/lib/pricing"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { getSettings } from "@/server/settings"

export const metadata: Metadata = { title: "Print", robots: { index: false } }
const PAPER = { invoice: "size: A4; margin: 14mm", label: "size: 100mm 150mm; margin: 4mm", receipt: "size: 80mm auto; margin: 3mm", tags: "size: 50mm 25mm; margin: 1.5mm" }

/** Paper sizes match the machines shops use here: A4, 100 x 150 mm courier labels, 80 mm receipts and 50 x 25 mm price tags. */
export default async function Print({ searchParams }: { searchParams: Promise<{ type?: string; ids?: string; copies?: string }> }) {
  const { type: t = "invoice", ids = "", copies = "1" } = await searchParams
  const type = (Object.hasOwn(PAPER, t) ? t : "invoice") as keyof typeof PAPER
  await requireStaff(type === "tags" ? "catalog" : "orders")
  const { shop, tax } = await getSettings()
  const list = ids.split(",").filter(Boolean).slice(0, 200)
  const orders = type === "tags" ? [] : await db.order.findMany({ where: { OR: [{ id: { in: list } }, { code: { in: list } }] }, include: { items: { include: { shipment: { select: { status: true } } } }, shipments: { include: { items: true, seller: { select: { name: true, phone: true } } } }, pickupPoint: true }, orderBy: { createdAt: "asc" } })
  const products = type === "tags" ? await db.product.findMany({ where: { id: { in: list } }, include: { variants: { where: { isActive: true }, orderBy: { position: "asc" } } } }) : []
  const address = <>{shop.address}<br />{[shop.supportPhone, shop.supportEmail].filter(Boolean).join(", ")}</>
  const sheets: React.ReactNode[] = type === "invoice" ? orders.map((o) => (
    <article key={o.id} className="mx-auto max-w-3xl">
      <div className="flex justify-between gap-8 border-b-2 border-ink pb-4"><div><p className="cond text-3xl font-extrabold">{shop.name}</p><p className="mt-1">{address}</p></div><div className="text-right"><h1 className="text-2xl">Invoice</h1><p>{o.code}<br />{day(o.createdAt)}</p></div></div>
      <div className="my-5 grid grid-cols-2 gap-8"><div><h2 className="text-base">Customer</h2><p>{o.name}<br />{o.phone && showPhone(o.phone)}</p></div>{o.channel === "WEB" && <div><h2 className="text-base">{o.pickupPoint ? "Collects at" : "Deliver to"}</h2><p>{o.pickupPoint ? `${o.pickupPoint.name}, ${o.pickupPoint.address}` : <>{o.line1}<br />{o.area}, {o.district}</>}</p></div>}</div>
      <table className="table"><thead><tr><th>Product</th><th>Code</th><th className="num">Price</th><th className="num">Quantity</th><th className="num">Total</th></tr></thead><tbody>{o.items.map((i) => <tr key={i.id}><td>{i.name}{i.variantName && `, ${i.variantName}`}{["CANCELLED", "RETURNED"].includes(i.shipment.status) && " (cancelled)"}</td><td>{i.sku}</td><td className="num">{money(i.unitPrice)}</td><td className="num">{i.qty}</td><td className="num">{money(i.lineTotal)}</td></tr>)}</tbody></table>
      <dl className="mt-4 ml-auto w-72 space-y-1">{orderAmounts(o).map(([label, amount]) => <div key={label} className="flex justify-between"><dt>{label}</dt><dd className="nums">{amount ? money(amount) : "Free"}</dd></div>)}<div className="flex justify-between border-t-2 border-ink pt-1 font-bold text-ink"><dt>Total</dt><dd className="nums">{money(o.total)}</dd></div>{o.refunded > 0 && <div className="flex justify-between"><dt>Refunded</dt><dd className="nums">{money(-o.refunded)}</dd></div>}</dl>
      <p className="mt-6">Payment: {PAYMENT_METHODS[o.paymentMethod]?.label ?? o.paymentMethod}, {(PAYMENT_STATUS_LABEL[o.paymentStatus] ?? o.paymentStatus).toLowerCase()}.</p>{tax.enabled && tax.inclusive && <p className="mt-1">Prices include VAT.</p>}{shop.invoiceNote && <p className="mt-1">{shop.invoiceNote}</p>}
    </article>
  )) : type === "label" ? orders.flatMap((o) => o.shipments.filter((p) => !["CANCELLED", "RETURNED"].includes(p.status)).map((p, i, all) => (
    <article key={p.id} className="mx-auto flex h-[142mm] w-[92mm] flex-col border-2 border-ink p-[3mm] text-[10.5pt] leading-snug text-ink">
      <p className="border-b border-ink pb-[2mm]"><strong className="cond text-lg">{p.seller?.name ?? shop.name}</strong><br />{p.seller ? showPhone(p.seller.phone) : shop.supportPhone}</p>
      <div className="flex-1 py-[3mm]"><p>To</p><p className="cond text-2xl leading-tight font-bold">{o.name}</p><p className="text-xl font-bold">{showPhone(o.phone)}</p><p className="mt-[1mm] text-[12pt]">{o.pickupPoint ? <>Collects at {o.pickupPoint.name}</> : <>{o.line1}<br />{o.area}<br /><strong>{o.district}</strong></>}</p>{o.note && <p className="mt-[2mm]">Note: {o.note}</p>}</div>
      <p className="border-y border-ink py-[2mm] text-[13pt]">{toCollect(o, p) ? <>Collect <strong className="cond text-2xl">{money(toCollect(o, p))}</strong></> : <strong>Paid. Collect nothing.</strong>}</p>
      <p className="py-[2mm] text-[9pt]">{p.items.map((x) => `${x.qty} x ${x.sku}`).join(", ")}</p>
      <Barcode text={o.code} className="h-[14mm] w-full" /><p className="nums text-center font-bold">{o.code}{all.length > 1 && `, parcel ${i + 1} of ${all.length}`}</p>
    </article>
  ))) : type === "receipt" ? orders.map((o) => (
    <article key={o.id} className="mx-auto w-[72mm] text-[9.5pt] leading-snug text-ink">
      <p className="text-center"><strong className="cond text-xl">{shop.name}</strong><br />{address}</p><p className="my-[2mm] border-y border-ink py-[1mm]">{o.code}<br />{dayTime(o.createdAt)}{o.phone && <><br />{o.name}, {showPhone(o.phone)}</>}</p>
      <table className="w-full"><tbody>{o.items.map((i) => <tr key={i.id} className="align-top"><td className="py-0.5">{i.name}{i.variantName && `, ${i.variantName}`}<br />{i.qty} x {money(i.unitPrice)}</td><td className="nums py-0.5 text-right">{money(i.lineTotal)}</td></tr>)}</tbody></table>
      <dl className="mt-[1mm] border-t border-ink pt-[1mm]">{orderAmounts(o).slice(1).map(([label, amount]) => <div key={label} className="flex justify-between"><dt>{label}</dt><dd>{amount ? money(amount) : "Free"}</dd></div>)}<div className="flex justify-between text-[12pt] font-bold"><dt>Total</dt><dd>{money(o.total)}</dd></div><div className="flex justify-between"><dt>Paid with</dt><dd>{PAYMENT_METHODS[o.paymentMethod]?.label ?? o.paymentMethod}</dd></div></dl>
      <Barcode text={o.code} className="mt-[3mm] h-[10mm] w-full" /><p className="mt-[1mm] text-center">{shop.invoiceNote || "Thank you"}</p>
    </article>
  )) : products.flatMap((p) => (p.variants.length ? p.variants : [null]).flatMap((v) => Array.from({ length: Math.min(100, Math.max(1, Number(copies) || 1)) }, (_, n) => (
    <article key={`${p.id}${v?.id}${n}`} className="mx-auto flex h-[22mm] w-[47mm] flex-col text-[7.5pt] leading-tight text-ink">
      <p className="truncate font-semibold">{p.name}{v && `, ${v.name}`}</p><p className="cond text-[12pt] font-bold">{money(v?.price ?? p.price)}</p><Barcode text={v?.sku ?? p.sku} className="min-h-0 w-full flex-1" /><p className="text-center">{v?.sku ?? p.sku}</p>
    </article>
  ))))
  return (
    <main className="p-6 print:p-0">
      <style>{`@page { ${PAPER[type]} } @media print { .sheet-of-paper { break-after: page } .sheet-of-paper:last-child { break-after: auto } }`}</style>
      <div className="no-print mb-6 flex flex-wrap items-center gap-4"><PrintButton /><p>{sheets.length ? "Set the margins to “none” or “default” in the print window. The paper size is chosen for you." : "Nothing to print."}</p></div>
      <div className="space-y-8 print:space-y-0">{sheets.map((s, i) => <div key={i} className="sheet-of-paper">{s}</div>)}</div>
    </main>
  )
}
