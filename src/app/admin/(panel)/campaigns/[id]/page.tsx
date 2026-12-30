import { notFound } from "next/navigation"
import { deleteCampaign, saveCampaign, sendCampaignAction, testCampaignAction } from "@/app/admin/catalog-actions"
import { Facts, Head, Panel } from "@/components/admin"
import { ActionButton, ActionForm, Field, Submit } from "@/components/form"
import { Crumbs, Prose } from "@/components/ui"
import { dayTime, plural } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { AUDIENCES, recipients } from "@/server/campaigns"
import { db } from "@/server/db"

export const metadata = { title: "Message" }
export default async function Campaign({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff("marketing")
  const { id } = await params
  const c = id === "new" ? null : ((await db.campaign.findUnique({ where: { id } })) ?? notFound())
  const size = c?.status === "DRAFT" ? (await recipients(c.channel, c.audience)).length : 0
  const title = c ? c.subject || "SMS" : "New message"
  return (
    <>
      <Crumbs items={[{ label: "Email and SMS", href: "/admin/campaigns" }, { label: title }]} />
      <div className="mt-2"><Head title={title} /></div>
      {c && c.status !== "DRAFT" ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"><Prose text={c.body} /><Panel title="Result"><Facts items={[["Sent", c.sentAt && dayTime(c.sentAt)], ["To", AUDIENCES[c.audience]], ["Handed over", c.sentCount], ["Failed", c.failCount]]} /></Panel></div>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ActionForm action={saveCampaign} extra={{ id: c?.id ?? null }} success="Saved" className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2"><Field as="select" name="channel" label="Send by" defaultValue={c?.channel} options={[{ value: "EMAIL", label: "Email" }, { value: "SMS", label: "SMS" }]} /><Field as="select" name="audience" label="To" defaultValue={c?.audience} options={Object.entries(AUDIENCES).map(([value, label]) => ({ value, label }))} /></div>
            <Field name="subject" label="Subject" defaultValue={c?.subject} hint="Not used for SMS." /><Field as="textarea" name="body" label="Message" required rows={10} defaultValue={c?.body} hint="An SMS holds 160 Latin letters or 70 Bangla letters. Longer ones cost more." />
            <div className="flex gap-3"><Submit>Save draft</Submit>{c && <ActionButton action={deleteCampaign} input={{ id: c.id }} goTo="/admin/campaigns" className="btn-bad" success="Deleted" confirm="Delete this draft?">Delete</ActionButton>}</div>
          </ActionForm>
          {c && <div className="space-y-6"><Panel title="1. Test it"><ActionForm action={testCampaignAction} extra={{ id: c.id }} success="Sent. Check that it looks right." className="space-y-3"><Field name="to" label={c.channel === "SMS" ? "Your number" : "Your email"} required defaultValue={c.channel === "SMS" ? "" : (user.email ?? "")} /><Submit className="btn-line btn-sm" busy="Sending">Send a test</Submit></ActionForm></Panel>
            <Panel title="2. Send it"><p className="mb-3">Goes to {plural(size, "person", "people")}. Save your changes first.</p><ActionButton action={sendCampaignAction} input={{ id: c.id }} className="btn-primary" success="On its way" confirm={`Send this to ${plural(size, "person", "people")} now?`}>Send now</ActionButton></Panel></div>}
        </div>
      )}
    </>
  )
}
