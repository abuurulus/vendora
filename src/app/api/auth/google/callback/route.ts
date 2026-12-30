import { cookies } from "next/headers"
import type { NextRequest } from "next/server"
import { claimAccount, isOnlyClaimed, signIn } from "@/server/account"
import { db } from "@/server/db"
import { env } from "@/server/env"
import { getSettings } from "@/server/settings"

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const jar = await cookies()
  const [state, next] = [jar.get("g_state")?.value, jar.get("g_next")?.value]
  jar.delete({ name: "g_state", path: "/api/auth/google" })
  const back = (path: string) => Response.redirect(env.appUrl + path, 303)
  try {
    const { google } = await getSettings()
    if (!google.enabled || !state || state !== q.get("state") || !q.get("code")) return back("/login?problem=google")
    const token = await (await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ code: q.get("code")!, client_id: google.clientId, client_secret: google.clientSecret, redirect_uri: `${env.appUrl}/api/auth/google/callback`, grant_type: "authorization_code" }),
    })).json()
    const profile = await (await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(10000) })).json()
    if (!profile.sub || !profile.email || !profile.email_verified) return back("/login?problem=google")
    const email = String(profile.email).toLowerCase()
    let user = await db.user.findUnique({ where: { googleId: String(profile.sub) } })
    if (!user) {
      const existing = await db.user.findUnique({ where: { email } })
      // Somebody else only typed this address into their own account. It belongs to the person Google just vouched for.
      const claimed = existing && isOnlyClaimed(existing, { email })
      if (claimed) await db.user.update({ where: { id: existing.id }, data: { email: null } })
      user = existing && !claimed
        ? await claimAccount(existing, { email }, String(profile.sub))
        : await db.user.create({ data: { name: String(profile.name ?? email.split("@")[0]).slice(0, 80), email, googleId: String(profile.sub), emailVerifiedAt: new Date() } })
    }
    if (user.isSuspended) return back("/login?problem=google")
    return back((await signIn(user.id, user.role, next)).goTo)
  } catch (error) {
    console.error("[google]", error)
    return back("/login?problem=google")
  }
}
