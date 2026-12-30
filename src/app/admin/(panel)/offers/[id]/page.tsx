import { notFound } from "next/navigation"
import { Head } from "@/components/admin"
import { Crumbs } from "@/components/ui"
import { dateInput } from "@/lib/fields"
import { fromMinor } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { OfferForm } from "./offer-form"

export const metadata = { title: "Offer" }
export default async function Offer({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff("marketing")
  const { id } = await params
  const d = id === "new" ? null : ((await db.deal.findUnique({ where: { id }, include: { items: { include: { product: { select: { name: true, price: true } } } } } })) ?? notFound())
  return (
    <>
      <Crumbs items={[{ label: "Offers", href: "/admin/offers" }, { label: d?.title ?? "New offer" }]} />
      <div className="mt-2"><Head title={d?.title ?? "New offer"} /></div>
      <OfferForm id={d?.id ?? null} title={d?.title ?? ""} startsAt={dateInput(d?.startsAt ?? new Date())} endsAt={dateInput(d?.endsAt ?? new Date(new Date().getTime() + 7 * 86400000))} isActive={d?.isActive ?? true} items={(d?.items ?? []).map((i) => ({ productId: i.productId, name: i.product.name, normal: i.product.price, price: fromMinor(i.price) }))} />
    </>
  )
}
