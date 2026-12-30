import type { NextRequest } from "next/server"
import { env } from "@/server/env"
import { finishBkash } from "@/server/payments"

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const path = await finishBkash(q.get("paymentID"), q.get("status")).catch((error) => {
    console.error("[bkash]", error)
    return "/track"
  })
  return Response.redirect(env.appUrl + path, 303)
}
