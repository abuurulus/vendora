import type { NextRequest } from "next/server"
import { env } from "@/server/env"
import { finishSslcommerz } from "@/server/payments"

/** SSLCommerz sends the customer back with a POST, and calls the same address with ?ipn=1 from its own servers. */
export async function POST(request: NextRequest) {
  const ipn = request.nextUrl.searchParams.has("ipn")
  try {
    const form = await request.formData()
    const text = (name: string) => form.get(name)?.toString()
    const path = await finishSslcommerz({ tran_id: text("tran_id"), val_id: text("val_id"), status: text("status") })
    return ipn ? new Response("OK") : Response.redirect(env.appUrl + path, 303)
  } catch (error) {
    console.error("[sslcommerz]", error)
    // A 500 makes SSLCommerz send the notification again.
    return ipn ? new Response("Try again", { status: 500 }) : Response.redirect(`${env.appUrl}/track`, 303)
  }
}
