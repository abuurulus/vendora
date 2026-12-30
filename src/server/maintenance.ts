import { existsSync } from "node:fs"
import { mkdir, readdir, unlink } from "node:fs/promises"
import path from "node:path"
import { dayKey } from "@/lib/format"
import { db } from "./db"
import { env } from "./env"
import { expireUnpaidOrders } from "./orders"

const DAY = 86400_000
const before = (days: number) => new Date(Date.now() - days * DAY)

export async function runMaintenance(): Promise<void> {
  await expireUnpaidOrders()
  await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  await db.verificationCode.deleteMany({ where: { expiresAt: { lt: before(1) } } })
  await db.rateLimit.deleteMany({ where: { resetAt: { lt: before(1) } } })
  await db.cart.deleteMany({ where: { userId: null, updatedAt: { lt: before(60) } } })
  await db.messageLog.deleteMany({ where: { createdAt: { lt: before(180) } } })
  if (process.env.NODE_ENV === "production") await backup(path.resolve(env.uploadDir, "../backups"))
}

/**
 * Writes one copy of the database a day and keeps the last 14.
 * ponytail: the shop waits while SQLite copies, about a second per 100 MB. Use Litestream when that starts to matter.
 */
export async function backup(folder: string, keep = 14): Promise<string | null> {
  const file = path.join(folder, `vendora-${dayKey(new Date())}.db`)
  if (!process.env.DATABASE_URL?.startsWith("file:") || existsSync(file)) return null
  await mkdir(folder, { recursive: true })
  await db.$executeRawUnsafe(`VACUUM INTO '${file.replaceAll("'", "''")}'`)
  const copies = (await readdir(folder)).filter((f) => /^vendora-\d{4}-\d\d-\d\d\.db$/.test(f)).sort()
  await Promise.all(copies.slice(0, -keep).map((f) => unlink(path.join(folder, f))))
  return file
}
