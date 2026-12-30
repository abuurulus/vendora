import Link from "next/link"
import { answerQuestion, deleteQuestion } from "@/app/admin/people-actions"
import { Filters, Head } from "@/components/admin"
import { ActionButton, ActionForm, Field, Submit } from "@/components/form"
import { day } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"

export const metadata = { title: "Questions" }
export default async function Questions({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireStaff("support")
  const query = await searchParams
  const rows = await db.question.findMany({ where: query.tab === "done" ? { answer: { not: null } } : { answer: null }, include: { product: { include: { seller: { select: { name: true } } } }, user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 100 })
  return (
    <>
      <Head title="Product questions" intro="Answers are public and shown on the product page. Sellers answer questions about their own products." />
      <Filters base="/admin/questions" params={query} name="tab" tabs={[{ value: "", label: "To answer" }, { value: "done", label: "Answered" }]} />
      <ul className="max-w-4xl divide-y divide-line border-b border-line">
        {rows.map((q) => (
          <li key={q.id} className="py-5"><p className="text-sm text-muted"><Link className="link" href={`/product/${q.product.slug}`}>{q.product.name}</Link>{q.product.seller && `, sold by ${q.product.seller.name}`}. {q.user.name}, {day(q.createdAt)}</p><p className="my-2 text-lg font-semibold text-ink">{q.body}</p>
            <ActionForm action={answerQuestion} extra={{ id: q.id }} success="Answer published" className="space-y-3"><Field as="textarea" name="answer" label="Answer" hideLabel={!q.answer} rows={2} required defaultValue={q.answer ?? ""} /><div className="flex gap-3"><Submit className="btn-primary btn-sm">{q.answer ? "Save answer" : "Publish answer"}</Submit><ActionButton action={deleteQuestion} input={{ id: q.id }} confirm="Delete this question?" success="Deleted">Delete</ActionButton></div></ActionForm>
          </li>
        ))}
        {!rows.length && <li className="py-8">{query.tab === "done" ? "No answered questions yet." : "Every question has an answer."}</li>}
      </ul>
    </>
  )
}
