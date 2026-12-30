import { cookies } from "next/headers"
import type { NextRequest } from "next/server"
import { safeNext } from "@/server/account"
import { randomToken } from "@/server/crypto"
import { env } from "@/server/env"
import { getSettings } from "@/server/settings"

export async function GET(request: NextRequest) {
  const { google } = await getSettings()
  if (!google.enabled || !google.clientId) return new Response("Not found", { status: 404 })
  const state = randomToken()
  const options = { httpOnly: true, sameSite: "lax" as const, secure: env.appUrl.startsWith("https://"), path: "/api/auth/google", maxAge: 600 }
  const jar = await cookies()
  jar.set("g_state", state, options)
  jar.set("g_next", safeNext(request.nextUrl.searchParams.get("next")) ?? "", options)
  const query = new URLSearchParams({ client_id: google.clientId, redirect_uri: `${env.appUrl}/api/auth/google/callback`, response_type: "code", scope: "openid email profile", state, prompt: "select_account" })
  return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${query}`)
}
