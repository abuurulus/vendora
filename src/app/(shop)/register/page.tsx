import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { safeNext } from "@/server/account"
import { currentUser } from "@/server/auth"
import { Gate } from "../gate"
import { Register } from "../sign-in"

export const metadata: Metadata = { title: "Create an account", robots: { index: false } }
export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; ref?: string }> }) {
  const [{ next: raw, ref }, user] = await Promise.all([searchParams, currentUser()])
  const next = safeNext(raw) ?? undefined
  if (user) redirect(next ?? "/account")
  return (
    <Gate at="/register" next={next}>
      <h1>{next === "/checkout" ? "Create your account to order" : "Create your account"}</h1>
      <p className="mt-2">It takes a minute, and you only do it once.</p>
      <div className="mt-6"><Register next={next} referral={ref?.slice(0, 20)} /></div>
    </Gate>
  )
}
