import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { deleteRecord, saveRecord } from "@/app/admin/actions"
import { Head } from "@/components/admin"
import { ActionButton } from "@/components/form"
import { RecordForm } from "@/components/record-form"
import { Crumbs } from "@/components/ui"
import { inputValue } from "@/lib/field-def"
import { requireStaff } from "@/server/auth"
import { RESOURCES } from "@/server/resources"

type Props = { params: Promise<{ resource: string; id: string }> }
const find = (name: string) => (Object.hasOwn(RESOURCES, name) ? RESOURCES[name] : notFound())
export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: find((await params).resource).title })

export default async function ResourceForm({ params }: Props) {
  const { resource, id } = await params
  const r = find(resource)
  await requireStaff(r.permission)
  const isNew = id === "new" && r.canAdd !== false
  const stored = isNew ? null : ((await r.table().findUnique({ where: { id } })) ?? notFound())
  const row = stored ? (r.load?.(stored) ?? stored) : null
  const fields = await r.fields(stored?.id ?? null)
  const blank = (f: (typeof fields)[number]) => (f.kind === "flag" ? true : f.kind === "select" ? f.options?.[0]?.value : f.name === "position" ? 0 : null)
  const title = stored ? r.name(stored) : `New ${r.one}`
  const base = `/admin/${resource}`
  return (
    <>
      <Crumbs items={[{ label: r.title, href: base }, { label: title }]} />
      <div className="mt-2"><Head title={title}>{stored && r.publicUrl && <Link href={r.publicUrl(stored)} className="btn btn-line btn-sm">See it in the shop</Link>}</Head></div>
      <RecordForm action={saveRecord} fields={fields} values={Object.fromEntries(fields.map((f) => [f.name, inputValue(f, row ? row[f.name] : blank(f))]))} extra={{ resource, id: stored?.id ?? null }} success="Saved" goTo={base}>
        <Link href={base} className="btn btn-line">Cancel</Link>
        {stored && <span className="ml-auto"><ActionButton action={deleteRecord} input={{ resource, id: stored.id }} className="btn-bad" success="Deleted" goTo={base} confirm={`Delete ${title}? This cannot be undone.`}>Delete</ActionButton></span>}
      </RecordForm>
    </>
  )
}
