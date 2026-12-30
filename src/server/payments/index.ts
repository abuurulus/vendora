import type { Order, Payment } from "@prisma/client"
import { fromMinor, toMinor } from "@/lib/format"
import { db } from "../db"
import { env } from "../env"
import { UserError } from "../errors"
import { publish } from "../events"
import { orderKey, orderPath, settleCharge } from "../orders"
import { getSettings } from "../settings"
import { createBkash, executeBkash } from "./bkash"
import { createSslcommerz, validateSslcommerz } from "./sslcommerz"

const amountText = (minor: number) => (minor / 100).toFixed(2)
const sameAmount = (text: string, minor: number) => toMinor(Number(text).toFixed(2)) === minor

/** Starts a charge and returns where to send the customer. */
export async function startPayment(order: Order): Promise<string> {
  if (order.paymentStatus !== "UNPAID") return orderPath(order.code)
  if (order.status === "CANCELLED") throw new UserError("This order was cancelled. Place a new one to continue.")
  if (!["BKASH", "SSLCOMMERZ", "TEST"].includes(order.paymentMethod)) return orderPath(order.code)

  const s = await getSettings()
  const payment = await db.payment.create({ data: { orderId: order.id, provider: order.paymentMethod, amount: order.total } })
  const key = orderKey(order.code)
  try {
    if (order.paymentMethod === "TEST") {
      if (!env.testPayments) throw new Error("Test payments are switched off")
      return `/pay/test/${payment.id}?key=${key}`
    }
    const started = order.paymentMethod === "BKASH"
      ? await createBkash(s.bkash, { invoice: order.code, amount: amountText(order.total), payer: order.phone, callbackUrl: `${env.appUrl}/api/payments/bkash` })
      : await createSslcommerz(s.sslcommerz, {
          ref: payment.id, amount: amountText(order.total), returnUrl: `${env.appUrl}/api/payments/sslcommerz`, ipnUrl: `${env.appUrl}/api/payments/sslcommerz?ipn=1`,
          name: order.name, email: order.email || s.shop.supportEmail || "customer@example.com", phone: order.phone, address: order.line1, district: order.district,
          items: await db.orderItem.count({ where: { orderId: order.id } }), label: `${s.shop.name} order ${order.code}`,
        })
    await db.payment.update({ where: { id: payment.id }, data: { providerRef: started.ref } })
    return started.url
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[pay] ${order.code}`, message)
    await db.payment.update({ where: { id: payment.id }, data: { status: "FAILED", detail: message.slice(0, 300) } })
    throw new UserError("The payment service did not respond. Your order is saved, so you can try again from the order page.")
  }
}

const fail = (id: string, detail: string) => db.payment.updateMany({ where: { id, status: "STARTED" }, data: { status: "FAILED", detail: detail.slice(0, 300) } })

async function hold(payment: Payment & { order: Order }, detail: string) {
  await db.payment.updateMany({ where: { id: payment.id, status: { not: "SUCCEEDED" } }, data: { status: "REVIEW", detail } })
  await db.order.updateMany({ where: { id: payment.orderId, paymentStatus: "UNPAID" }, data: { paymentStatus: "REVIEW", expiresAt: null } })
  publish("staff", { type: "payment", title: `Check the payment for ${payment.order.code}`, href: "/admin/payments" })
}

/** bKash returns the customer here with ?paymentID=…&status=… */
export async function finishBkash(paymentID: string | null, status: string | null): Promise<string> {
  const payment = paymentID ? await db.payment.findFirst({ where: { provider: "BKASH", providerRef: paymentID }, include: { order: true } }) : null
  if (!payment) return "/cart"
  const back = orderPath(payment.order.code)
  if (payment.status === "SUCCEEDED") return back
  if (status !== "success") {
    await fail(payment.id, status === "cancel" ? "Cancelled by the customer" : "Declined by bKash")
    return `${back}&payment=${status === "cancel" ? "cancelled" : "failed"}`
  }
  const result = await executeBkash((await getSettings()).bkash, paymentID!)
  if (!result.completed || !result.txnId) {
    await fail(payment.id, result.message || "bKash did not complete the payment")
    return `${back}&payment=failed`
  }
  if (result.invoice !== payment.order.code || !sameAmount(result.amount, payment.amount)) {
    await hold(payment, `bKash reported ${result.amount} for ${result.invoice}, transaction ${result.txnId}`)
    return back
  }
  await settleCharge(payment.id, result.txnId, "bKash")
  return back
}

/** Used for the customer's return and for the server-to-server IPN. Both may arrive, in any order. */
export async function finishSslcommerz(fields: { tran_id?: string; val_id?: string; status?: string }): Promise<string> {
  const payment = fields.tran_id ? await db.payment.findFirst({ where: { id: fields.tran_id, provider: "SSLCOMMERZ" }, include: { order: true } }) : null
  if (!payment) return "/cart"
  const back = orderPath(payment.order.code)
  if (payment.status === "SUCCEEDED") return back
  if (!fields.val_id) {
    await fail(payment.id, `SSLCommerz: ${fields.status ?? "no status"}`)
    return `${back}&payment=${fields.status === "CANCELLED" ? "cancelled" : "failed"}`
  }
  const result = await validateSslcommerz((await getSettings()).sslcommerz, fields.val_id)
  if (!result.valid || result.ref !== payment.id) {
    await fail(payment.id, "SSLCommerz could not confirm the payment")
    return `${back}&payment=failed`
  }
  if (result.currency !== "BDT" || !sameAmount(result.amount, payment.amount)) {
    await hold(payment, `SSLCommerz reported ${result.amount} ${result.currency}, transaction ${result.txnId}`)
  } else if (result.risky) {
    await hold(payment, `Marked as risky by SSLCommerz, transaction ${result.txnId}. Call the customer before approving.`)
  } else {
    await settleCharge(payment.id, result.txnId, result.method)
  }
  return back
}

/** The customer sent money by hand and typed in the transaction ID. Staff confirm it. */
export async function submitManualPayment(order: Order, txnId: string): Promise<void> {
  if (order.paymentMethod !== "MANUAL" || order.paymentStatus !== "UNPAID" || order.status === "CANCELLED") throw new UserError("This order is not waiting for a payment.")
  const taken = await db.payment.findFirst({ where: { provider: "MANUAL", txnId } })
  if (taken) throw new UserError("That transaction ID has already been used.", { txnId: "Already used" })
  await db.$transaction([
    db.payment.create({ data: { orderId: order.id, provider: "MANUAL", amount: order.total, status: "REVIEW", txnId } }),
    db.order.update({ where: { id: order.id }, data: { paymentStatus: "REVIEW", expiresAt: null } }),
    db.orderEvent.create({ data: { orderId: order.id, message: `Transaction ID ${txnId} submitted for ${fromMinor(order.total)} taka` } }),
  ])
  publish("staff", { type: "payment", title: `Check the payment for ${order.code}`, href: "/admin/payments" })
}
