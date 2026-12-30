import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { safeNext } from "@/server/account"
import { currentUser } from "@/server/auth"
import { Register } from "../sign-in"

export const metadata: Metadata = { title: "Create an account", robots: { index: false } }
export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; ref?: string }> }) {
  const [{ next: raw, ref }, user] = await Promise.all([searchParams, currentUser()])
  const next = safeNext(raw) ?? undefined
  if (user) redirect(next ?? "/account")
  return (
    <div className="wrap max-w-lg! pt-8">
      <h1>Create an account</h1>
      <p className="mt-2">Save your address, see past orders and return items without calling us.</p>
      <div className="mt-6"><Register next={next} referral={ref?.slice(0, 20)} /></div>
      <p className="mt-8 border-t border-line pt-5">Already registered? <Link href="/login" className="link">Sign in</Link>.</p>
    </div>
  )
}
