import { execSync } from "node:child_process"
import { mkdirSync, rmSync } from "node:fs"

/** Every run starts from an empty database built by the real migrations. */
export default function setup() {
  mkdirSync("storage", { recursive: true })
  for (const suffix of ["", "-wal", "-shm", "-journal"]) rmSync(`storage/test.db${suffix}`, { force: true })
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: "file:../storage/test.db" }, stdio: "pipe" })
}
