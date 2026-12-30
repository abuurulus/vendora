import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { canSendCodes, safeNext } from "@/server/account"
import { currentUser } from "@/server/auth"
import { getSettings } from "@/server/settings"
import { SignIn } from "../sign-in"

export const metadata: Metadata = { title: "Sign in", robots: { index: false } }
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; problem?: string }> }) {
  const [{ next: raw, problem }, user, { google }, codes] = await Promise.all([searchParams, currentUser(), getSettings(), canSendCodes()])
  const next = safeNext(raw) ?? undefined
  if (user) redirect(next ?? "/account")
  return (
    <div className="wrap max-w-lg! pt-8">
      <h1>Sign in</h1>
      {problem === "google" && <p className="notice notice-bad mt-4">Google sign-in did not work. Try again or use your password.</p>}
      <div className="mt-6"><SignIn next={next} codes={codes} google={google.enabled && Boolean(google.clientId)} /></div>
      <p className="mt-8 border-t border-line pt-5">New here? <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="link">Create an account</Link>. You can also order without one.</p>
    </div>
  )
}
