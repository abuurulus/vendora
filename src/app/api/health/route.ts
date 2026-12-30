import { db } from "@/server/db"

/** For uptime monitors and the Docker health check. */
export async function GET() {
  try {
    await db.setting.count()
    return Response.json({ ok: true })
  } catch {
    return Response.json({ ok: false }, { status: 503 })
  }
}
