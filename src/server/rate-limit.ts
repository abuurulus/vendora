import { headers } from "next/headers"
import { db } from "./db"
import { UserError } from "./errors"

/** The address added by the nearest proxy. Run the app behind one (Caddy, nginx) so callers cannot set it themselves. */
export async function clientIp(): Promise<string> {
  const forwarded = (await headers()).get("x-forwarded-for")
  return forwarded?.split(",").at(-1)?.trim() || "unknown"
}

/**
 * Mobile networks in Bangladesh put many customers behind one address. Limits per address are therefore generous,
 * and the strict ones count per account, phone number or email address.
 */
export async function rateLimit(key: string, max: number, windowSeconds: number): Promise<void> {
  const now = Date.now()
  const resetAt = new Date(now + windowSeconds * 1000)
  const row = await db.rateLimit.upsert({ where: { key }, create: { key, count: 1, resetAt }, update: { count: { increment: 1 } } })
  if (row.resetAt.getTime() <= now) {
    await db.rateLimit.update({ where: { key }, data: { count: 1, resetAt } })
    return
  }
  if (row.count > max) {
    const minutes = Math.ceil((row.resetAt.getTime() - now) / 60000)
    throw new UserError(`Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`)
  }
}
