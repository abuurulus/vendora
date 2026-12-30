import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { ActionButton } from "@/components/form"
import { money } from "@/lib/format"
import { db } from "@/server/db"
import { env } from "@/server/env"
import { orderKeyValid } from "@/server/orders"
import { finishTestPayment } from "./actions"

export const metadata: Metadata = { title: "Test payment", robots: { index: false } }
/** Exists only while PAYMENTS_TEST_MODE=1. */
export default async function TestPaymentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ key?: string }> }) {
  const [{ id }, { key = "" }] = await Promise.all([params, searchParams])
  const payment = env.testPayments ? await db.payment.findFirst({ where: { id, provider: "TEST" }, include: { order: true } }) : null
  if (!payment || !orderKeyValid(payment.order.code, key)) notFound()
  return (
    <div className="wrap max-w-lg! pt-8">
      <h1>Test payment</h1>
      <p className="mt-2">This page stands in for bKash or a card. Nobody is charged.</p>
      <p className="cond nums my-6 text-[2.5rem] font-extrabold">{money(payment.amount)}</p>
      <div className="flex gap-3"><ActionButton action={finishTestPayment} input={{ id, key, pay: true }} className="btn-buy">Pay</ActionButton><ActionButton action={finishTestPayment} input={{ id, key, pay: false }} className="btn-line">Cancel</ActionButton></div>
    </div>
  )
}
