import { cache } from "react"
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import type { Permission, Role } from "@/lib/constants"
import { parseJson } from "@/lib/format"
import { db } from "./db"
import { env } from "./env"
import { randomToken, sha256 } from "./crypto"
import { clientIp } from "./rate-limit"

const COOKIE = "vendora_session"
const DAYS = 30

export type SessionUser = {
  id: string
  name: string
  email: string | null
  phone: string | null
  role: Role
  permissions: Permission[]
  seller: { id: string; status: string; name: string } | null
  walletBalance: number
}

export const cookieOptions = (maxAgeDays: number) => ({
  httpOnly: true, sameSite: "lax" as const, secure: env.appUrl.startsWith("https://"), path: "/", maxAge: maxAgeDays * 86400,
})

export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return null
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { staffRole: true, seller: { select: { id: true, status: true, name: true } } } } },
  })
  if (!session || session.expiresAt < new Date() || session.user.isSuspended) return null
  const { user } = session
  return {
    id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role as Role, walletBalance: user.walletBalance,
    permissions: parseJson<Permission[]>(user.staffRole?.permissions, []), seller: user.seller,
  }
})

export async function startSession(userId: string): Promise<void> {
  const token = randomToken()
  const agent = (await headers()).get("user-agent")?.slice(0, 200)
  await db.session.create({ data: { userId, tokenHash: sha256(token), ip: await clientIp(), userAgent: agent, expiresAt: new Date(Date.now() + DAYS * 86400_000) } })
  await db.user.update({ where: { id: userId }, data: { lastSeenAt: new Date() } })
  ;(await cookies()).set(COOKIE, token, cookieOptions(DAYS))
}

export async function endSession(): Promise<void> {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  if (token) await db.session.deleteMany({ where: { tokenHash: sha256(token) } })
  jar.delete(COOKIE)
}

/** Signs the user out everywhere, optionally keeping the browser they are using now. */
export async function endAllSessions(userId: string, keepCurrent = false): Promise<void> {
  const token = keepCurrent ? (await cookies()).get(COOKIE)?.value : undefined
  await db.session.deleteMany({ where: { userId, ...(token ? { NOT: { tokenHash: sha256(token) } } : {}) } })
}

export const isStaff = (user: SessionUser | null) => user?.role === "ADMIN" || user?.role === "STAFF"
/** "admin" is not a permission that a role can have: only owners pass. */
export type Needs = Permission | "admin"
export const can = (user: SessionUser | null, needs: Needs) =>
  user?.role === "ADMIN" || (user?.role === "STAFF" && needs !== "admin" && user.permissions.includes(needs))

// Page guards. Actions are guarded separately in action.ts.
export async function requireUser(next: string): Promise<SessionUser> {
  return (await currentUser()) ?? redirect(`/login?next=${encodeURIComponent(next)}`)
}
export async function requireStaff(needs?: Needs): Promise<SessionUser> {
  const user = await currentUser()
  if (!user || !isStaff(user)) redirect("/admin/login")
  if (needs && !can(user, needs)) redirect("/admin/no-access")
  return user
}
export async function requireSeller(): Promise<SessionUser & { seller: NonNullable<SessionUser["seller"]> }> {
  const user = await requireUser("/seller")
  if (user.seller?.status !== "ACTIVE") redirect("/sell")
  return user as SessionUser & { seller: NonNullable<SessionUser["seller"]> }
}
export async function requireRider(): Promise<SessionUser> {
  const user = await requireUser("/rider")
  if (user.role !== "RIDER") redirect("/account")
  return user
}
