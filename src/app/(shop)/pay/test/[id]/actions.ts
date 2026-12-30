"use server"

import { z } from "zod"
import { publicAction } from "@/server/action"
import { db } from "@/server/db"
import { env } from "@/server/env"
import { UserError } from "@/server/errors"
import { orderKeyValid, orderPath, settleCharge } from "@/server/orders"

export const finishTestPayment = publicAction(z.object({ id: z.string().max(60), key: z.string().max(200), pay: z.boolean() }), async ({ id, key, pay }) => {
  const payment = env.testPayments ? await db.payment.findFirst({ where: { id, provider: "TEST" }, include: { order: true } }) : null
  if (!payment || !orderKeyValid(payment.order.code, key)) throw new UserError("Test payments are switched off.")
  if (pay) await settleCharge(payment.id, `TEST-${payment.id}`, "Test payment")
  else await db.payment.updateMany({ where: { id, status: "STARTED" }, data: { status: "FAILED", detail: "Cancelled by the customer" } })
  return { goTo: orderPath(payment.order.code) + (pay ? "" : "&payment=cancelled") }
})
