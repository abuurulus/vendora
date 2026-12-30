import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { ActionForm, Field, Submit } from "@/components/form"
import { canSendCodes } from "@/server/account"
import { currentUser, isStaff } from "@/server/auth"
import { getSettings } from "@/server/settings"
import { staffLoginAction } from "../../(shop)/account-actions"

export const metadata: Metadata = { title: "Staff sign-in", robots: { index: false } }
export default async function StaffLogin({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const [user, { shop }, { next }, codes] = await Promise.all([currentUser(), getSettings(), searchParams, canSendCodes()])
  if (isStaff(user)) redirect("/admin")
  return (
    <main className="mx-auto w-full max-w-sm px-4 pt-[14vh]">
      <p className="cond w-fit bg-brand px-3 py-1.5 text-2xl font-extrabold text-on-brand">{shop.name}</p>
      <h1 className="mt-6 mb-5 text-[1.75rem]">Staff sign-in</h1>
      <ActionForm action={staffLoginAction} extra={{ next }} className="space-y-4">
        <Field name="login" label="Email or mobile number" required autoComplete="username" autoFocus />
        <Field name="password" label="Password" type="password" required autoComplete="current-password" />
        <Submit busy="Signing in" className="btn-primary w-full">Sign in</Submit>
      </ActionForm>
      <p className="mt-6 text-[0.9375rem]">Forgot it? {codes && <><Link href="/forgot" className="link">Get a code</Link> to choose a new one. </>}An owner can also give you one under Staff. Owners can run <code>npm run admin:create</code> on the server.</p>
    </main>
  )
}
