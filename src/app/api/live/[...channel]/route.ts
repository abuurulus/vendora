import type { NextRequest } from "next/server"
import type { Permission } from "@/lib/constants"
import { can, currentUser, isStaff } from "@/server/auth"
import { eventStream, type LiveEvent } from "@/server/events"
import { findMyOrder } from "@/server/orders"

/** The part of the admin a colleague must be allowed to open before they hear about it. */
const NEEDS: Record<LiveEvent["type"], Permission> = { order: "orders", return: "orders", status: "orders", payment: "payments", message: "support", stock: "catalog", seller: "sellers" }

/** /api/live/staff, /api/live/seller, /api/live/order/<code>?key=… Each checks who is listening. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ channel: string[] }> }) {
  const [kind, code] = (await params).channel
  const user = await currentUser()
  if (kind === "staff" && isStaff(user)) return eventStream("staff", request.signal, (event) => can(user, NEEDS[event.type]))
  if (kind === "seller" && user?.seller?.status === "ACTIVE") return eventStream(`seller:${user.seller.id}`, request.signal)
  if (kind === "order" && code) {
    const order = await findMyOrder(code, request.nextUrl.searchParams.get("key"))
    if (order) return eventStream(`order:${order.code}`, request.signal)
  }
  return new Response("Not found", { status: 404 })
}
