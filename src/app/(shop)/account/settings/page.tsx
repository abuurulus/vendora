import type { Metadata } from "next"
import { ActionButton, ActionForm, AskedField, Check, CodeField, Field, Submit } from "@/components/form"
import { dayTime, showPhone } from "@/lib/format"
import { requireUser } from "@/server/auth"
import { db } from "@/server/db"
import { changePassword, saveProfile, signOutEverywhere } from "../../account-actions"

export const metadata: Metadata = { title: "Profile and password" }
export default async function SettingsPage() {
  const session = await requireUser("/account/settings")
  const user = await db.user.findUniqueOrThrow({ where: { id: session.id }, include: { sessions: { where: { expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } } } })
  return (
    <div className="max-w-xl space-y-12">
      <section><h1 className="mb-5">Profile</h1>
        <ActionForm key={`${user.email} ${user.phone}`} action={saveProfile} success="Profile saved" className="space-y-4">
          <Field name="name" label="Name" required defaultValue={user.name} autoComplete="name" />
          <Field name="email" label="Email" type="email" defaultValue={user.email ?? ""} autoComplete="email" />
          <Field name="phone" label="Mobile number" type="tel" defaultValue={user.phone ? showPhone(user.phone) : ""} autoComplete="tel" />
          <Check name="marketingOptIn" label="Tell me about offers and new stock" defaultChecked={user.marketingOptIn} />
          <AskedField name="current" label="Current password" type="password" required autoComplete="current-password" />
          <CodeField />
          <Submit>Save profile</Submit>
        </ActionForm>
      </section>
      <section><h2 className="mb-4">Password</h2>
        <ActionForm action={changePassword} success="Password changed. Other devices were signed out." resetOnSuccess className="space-y-4">
          {user.passwordHash && <Field name="current" label="Current password" type="password" required autoComplete="current-password" />}
          <Field name="password" label="New password" type="password" required autoComplete="new-password" hint="At least 10 characters." />
          <Submit>Change password</Submit>
        </ActionForm>
      </section>
      <section><h2 className="mb-3">Signed-in devices</h2>
        <ul className="divide-y divide-line border-y border-line">{user.sessions.map((s) => <li key={s.id} className="py-2.5"><span className="text-ink">{device(s.userAgent)}</span><span className="block text-[0.9375rem] text-muted">Signed in {dayTime(s.createdAt)}</span></li>)}</ul>
        {user.sessions.length > 1 && <div className="mt-4"><ActionButton action={signOutEverywhere} success="Other devices were signed out">Sign out the other devices</ActionButton></div>}
      </section>
    </div>
  )
}
function device(agent: string | null): string {
  const browser = /Edg\//.test(agent ?? "") ? "Edge" : /Firefox\//.test(agent ?? "") ? "Firefox" : /Chrome\//.test(agent ?? "") ? "Chrome" : /Safari\//.test(agent ?? "") ? "Safari" : "A browser"
  const system = /Android/.test(agent ?? "") ? "Android" : /iPhone|iPad/.test(agent ?? "") ? "iPhone or iPad" : /Windows/.test(agent ?? "") ? "Windows" : /Mac OS/.test(agent ?? "") ? "Mac" : /Linux/.test(agent ?? "") ? "Linux" : null
  return system ? `${browser} on ${system}` : browser
}
