"use server"

import { z } from "zod"
import { zText } from "@/lib/fields"
import { action } from "@/server/action"
import { db } from "@/server/db"
import { UserError } from "@/server/errors"
import { publish } from "@/server/events"
import { moveShipment } from "@/server/orders"

const myParcel = async (id: string, riderId: string) => (await db.shipment.findFirst({ where: { id, riderId, status: "SHIPPED" }, include: { order: true } })) ?? (() => { throw new UserError("This parcel is no longer on your list.") })()

export const delivered = action("rider", z.object({ id: z.string() }), async ({ id }, user) => {
  await myParcel(id, user.id)
  await moveShipment(id, { to: "DELIVERED" }, user)
})

export const notDelivered = action("rider", z.object({ id: z.string(), next: z.enum(["RETRY", "RETURN"]), reason: zText("what happened", 200) }), async ({ id, next, reason }, user) => {
  const parcel = await myParcel(id, user.id)
  if (next === "RETURN") return void (await moveShipment(id, { to: "RETURNED", reason }, user))
  await db.orderEvent.create({ data: { orderId: parcel.orderId, actorName: user.name, message: `We could not deliver today: ${reason}. We will try again.` } })
  publish("staff", { type: "order", title: `${parcel.order.code} was not delivered: ${reason}`, href: `/admin/orders/${parcel.order.code}` })
})
