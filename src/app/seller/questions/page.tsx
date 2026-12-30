import Link from "next/link"
import { Head } from "@/components/admin"
import { ActionForm, Field, Submit } from "@/components/form"
import { day } from "@/lib/format"
import { requireSeller } from "@/server/auth"
import { db } from "@/server/db"
import { answerMyQuestion } from "../actions"

export const metadata = { title: "Questions" }
export default async function SellerQuestions() {
  const { seller } = await requireSeller()
  const rows = await db.question.findMany({ where: { product: { sellerId: seller.id } }, include: { product: true, user: { select: { name: true } } }, orderBy: [{ answeredAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }], take: 100 })
  return (
    <>
      <Head title="Questions" intro="Answers are public. A clear answer saves you the next ten questions." />
      <ul className="max-w-4xl divide-y divide-line border-y border-line">
        {rows.map((q) => <li key={q.id} className="py-5"><p className="text-sm text-muted"><Link className="link" href={`/product/${q.product.slug}`}>{q.product.name}</Link>. {q.user.name}, {day(q.createdAt)}</p><p className="my-2 text-lg font-semibold text-ink">{q.body}</p><ActionForm action={answerMyQuestion} extra={{ id: q.id }} success="Answer published" className="space-y-3"><Field as="textarea" name="answer" label="Answer" hideLabel required rows={2} defaultValue={q.answer ?? ""} /><Submit className={q.answer ? "btn-line btn-sm" : "btn-primary btn-sm"}>{q.answer ? "Save answer" : "Publish answer"}</Submit></ActionForm></li>)}
        {!rows.length && <li className="py-8">No questions yet.</li>}
      </ul>
    </>
  )
}
