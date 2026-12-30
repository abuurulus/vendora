import { notFound } from "next/navigation"
import { saveSection, sendTest } from "@/app/admin/actions"
import { Head } from "@/components/admin"
import { ActionForm, Field, Submit } from "@/components/form"
import { RecordForm } from "@/components/record-form"
import { Crumbs } from "@/components/ui"
import { inputValue } from "@/lib/field-def"
import { requireStaff } from "@/server/auth"
import { SETTING_PAGES } from "@/server/setting-fields"
import { isService, settingsForForm, type SettingsKey } from "@/server/settings"

export const metadata = { title: "Settings" }
export default async function Section({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params
  const user = await requireStaff(isService(section) ? "admin" : "settings")
  if (!Object.hasOwn(SETTING_PAGES, section)) notFound()
  const page = SETTING_PAGES[section as SettingsKey]
  const { values, saved } = await settingsForForm(section as SettingsKey)
  return (
    <>
      <Crumbs items={[{ label: "Settings", href: "/admin/settings" }, { label: page.title }]} />
      <div className="mt-2"><Head title={page.title} intro={page.intro} /></div>
      <RecordForm action={saveSection} fields={page.fields} values={Object.fromEntries(page.fields.map((f) => [f.name, inputValue(f, values[f.name])]))} saved={saved} extra={{ section }} success="Saved" />
      {["email", "sms", "whatsapp"].includes(section) && (
        <section className="mt-10 max-w-md border-t border-line pt-6"><h2 className="mb-3 text-xl">Try it</h2>
          <ActionForm action={sendTest} extra={{ channel: section }} success="Sent. Check that it arrived." className="space-y-3"><Field name="to" label={section === "email" ? "Send a test email to" : "Send a test to this number"} required defaultValue={section === "email" ? (user.email ?? "") : ""} /><Submit busy="Sending" className="btn-line">Send a test</Submit></ActionForm>
        </section>
      )}
    </>
  )
}
