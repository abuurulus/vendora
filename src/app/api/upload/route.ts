import type { NextRequest } from "next/server"
import { currentUser, isStaff } from "@/server/auth"
import { env } from "@/server/env"
import { UserError } from "@/server/errors"
import { saveImage } from "@/server/media"
import { rateLimit } from "@/server/rate-limit"

export async function POST(request: NextRequest) {
  // Server actions check the origin themselves. A plain route has to do it here.
  const origin = request.headers.get("origin")
  if (origin && origin !== new URL(env.appUrl).origin && new URL(origin).host !== request.headers.get("host")) return Response.json({ error: "Not allowed" }, { status: 403 })
  const user = await currentUser()
  if (!user || (!isStaff(user) && user.seller?.status !== "ACTIVE")) return Response.json({ error: "Sign in again to upload photos." }, { status: 401 })
  try {
    await rateLimit(`upload:${user.id}`, 200, 3600)
    const file = (await request.formData()).get("file")
    if (!(file instanceof File)) throw new UserError("Choose a photo first.")
    return Response.json(await saveImage(file, user.id))
  } catch (error) {
    if (error instanceof UserError) return Response.json({ error: error.message }, { status: 400 })
    console.error("[upload]", error)
    return Response.json({ error: "The photo could not be saved. Try again." }, { status: 500 })
  }
}
