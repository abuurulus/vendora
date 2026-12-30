import { PrismaClient } from "@prisma/client"

const store = globalThis as unknown as { __db?: PrismaClient }

/**
 * SQLite has one writer. With several connections, checkouts that start together block each other until they
 * time out, so everything shares one connection and queues for a few milliseconds instead.
 * Because of that, code inside `$transaction` must only use `tx`: calling `db` there would wait for itself.
 */
function connect() {
  const url = process.env.DATABASE_URL ?? ""
  const sqlite = url.startsWith("file:")
  const client = new PrismaClient({
    transactionOptions: { maxWait: 10000, timeout: 15000 },
    ...(sqlite ? { datasourceUrl: `${url}${url.includes("?") ? "&" : "?"}connection_limit=1` } : {}),
  })
  // Lets backups and scripts read while the shop is writing. Saved in the database file itself.
  if (sqlite) void client.$queryRawUnsafe("PRAGMA journal_mode = WAL").catch(() => {})
  return client
}

export const db = (store.__db ??= connect())
export type Tx = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">
