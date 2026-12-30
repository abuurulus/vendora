import Link from "next/link"
import { moderateReview, replyToReview } from "@/app/admin/people-actions"
import { Filters, Head } from "@/components/admin"
import { ActionButton, ActionForm, Dialog, Field, Submit } from "@/components/form"
import { Status } from "@/components/ui"
import { day } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Reviews" }
export default async function Reviews({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaff("support")
  const query = await searchParams
  const rows = await db.review.findMany({ where: { status: query.status || "PENDING" }, include: { product: { select: { name: true, slug: true } }, user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 100 })
  return (
    <>
      <Head title="Reviews" intro="Only customers who received a product can review it. Publish honest ones, also when they are critical." />
      <Filters base="/admin/reviews" params={query} tabs={[{ value: "", label: "To read" }, { value: "PUBLISHED", label: "Published" }, { value: "HIDDEN", label: "Hidden" }]} />
      <ul className="max-w-4xl divide-y divide-line border-b border-line">
        {rows.map((r) => (
          <li key={r.id} className="py-5"><p className="flex flex-wrap gap-x-4"><strong className="text-ink">{r.rating} out of 5</strong><Link className="link" href={`/product/${r.product.slug}`}>{r.product.name}</Link><span className="text-muted">{r.user.name}, {day(r.createdAt)}</span><Status value={r.status} label={r.status === "PENDING" ? "To read" : undefined} /></p><p className="my-2 max-w-prose text-ink">{r.body}</p>{r.reply && <p className="mb-2 max-w-prose border-l-4 border-line pl-3">Our reply: {r.reply}</p>}
            <div className="flex flex-wrap gap-2">{r.status !== "PUBLISHED" && <ActionButton action={moderateReview} input={{ id: r.id, status: "PUBLISHED" }} className="btn-primary btn-sm" success="Published">Publish</ActionButton>}{r.status !== "HIDDEN" && <ActionButton action={moderateReview} input={{ id: r.id, status: "HIDDEN" }} success="Hidden">Hide</ActionButton>}<Dialog trigger={r.reply ? "Change reply" : "Reply"} title="Public reply"><ActionForm action={replyToReview} extra={{ id: r.id }} success="Saved" className="space-y-4"><Field as="textarea" name="reply" label="Reply" rows={4} defaultValue={r.reply ?? ""} hint="Shown under the review. Empty removes it." /><Submit>Save</Submit></ActionForm></Dialog></div>
          </li>
        ))}
        {!rows.length && <li className="py-8">Nothing here.</li>}
      </ul>
    </>
  )
}
