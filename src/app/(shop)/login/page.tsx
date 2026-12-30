import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { canSendCodes, safeNext } from "@/server/account"
import { currentUser } from "@/server/auth"
import { getSettings } from "@/server/settings"
import { Gate } from "../gate"
import { SignIn } from "../sign-in"

export const metadata: Metadata = { title: "Sign in", robots: { index: false } }
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; problem?: string }> }) {
  const [{ next: raw, problem }, user, { google }, codes] = await Promise.all([searchParams, currentUser(), getSettings(), canSendCodes()])
  const next = safeNext(raw) ?? undefined
  if (user) redirect(next ?? "/account")
  return (
    <Gate at="/login" next={next}>
      <h1>{next === "/checkout" ? "Sign in to order" : "Welcome back"}</h1>
      {problem === "google" && <p className="notice notice-bad mt-4">Google sign-in did not work. Try again or use your password.</p>}
      <div className="mt-6"><SignIn next={next} codes={codes} google={google.enabled && Boolean(google.clientId)} /></div>
    </Gate>
  )
}
