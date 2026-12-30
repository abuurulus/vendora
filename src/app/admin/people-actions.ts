"use server"

import { z } from "zod"
import { zFlag, zMoney, zOptional, zPercentOptional, zText } from "@/lib/fields"
import { money } from "@/lib/format"
import { action, audit } from "@/server/action"
import { endAllSessions } from "@/server/auth"
import { splitTags } from "@/server/customers"
import { db, type Tx } from "@/server/db"
import { env } from "@/server/env"
import { UserError } from "@/server/errors"
import { later, notify } from "@/server/notify"

const id = z.string().min(1)

// ── Customers ────────────────────────────────────────────────────────

export const addCustomerNote = action("customers", z.object({ id, body: zText("a note", 1000) }), async ({ id, body }, user) => {
  await db.customerNote.create({ data: { customerId: id, body, authorName: user.name } })
})
export const deleteCustomerNote = action("customers", z.object({ id }), async ({ id }) => { await db.customerNote.delete({ where: { id } }) })
export const saveTags = action("customers", z.object({ id, tags: zOptional(200) }), async ({ id, tags }) => { await db.user.update({ where: { id }, data: { tags: splitTags(tags).join(",") } }) })

export const suspendCustomer = action("customers", z.object({ id, suspended: z.boolean() }), async ({ id, suspended }, user) => {
  const person = await db.user.findUniqueOrThrow({ where: { id } })
  if (person.role === "ADMIN" || person.role === "STAFF") throw new UserError("This is a colleague. Change their access under Staff.")
  await db.user.update({ where: { id }, data: { isSuspended: suspended } })
  if (suspended) await endAllSessions(id)
  await audit(user, suspended ? "blocked" : "unblocked", "customer", id, person.name)
})

/** Store credit added or taken away by hand. The balance can never go below zero. */
export const changeCredit = action("payments", z.object({ id, how: z.enum(["ADD", "TAKE"]), amount: zMoney, note: zText("a reason", 200) }), async ({ id, how, amount, note }, user) => {
  if (amount <= 0) throw new UserError("Enter an amount.", { amount: "Enter an amount" })
  const delta = how === "ADD" ? amount : -amount
  await db.$transaction(async (tx) => {
    const done = await tx.user.updateMany({ where: { id, ...(delta < 0 ? { walletBalance: { gte: amount } } : {}) }, data: { walletBalance: { increment: delta } } })
    if (!done.count) throw new UserError("The customer has less credit than that.", { amount: "More than the balance" })
    await tx.walletEntry.create({ data: { userId: id, amount: delta, reason: "ADJUSTMENT", note } })
  })
  await audit(user, how === "ADD" ? "added" : "took away", "store credit", id, `${money(amount)}: ${note}`)
})

// ── Inbox ────────────────────────────────────────────────────────────

export const startConversation = action("support", z.object({ userId: id, subject: zText("a subject", 120), body: zText("a message", 3000) }), async ({ userId, subject, body }, user) => {
  const person = await db.user.findUniqueOrThrow({ where: { id: userId } })
  const made = await db.conversation.create({ data: { subject, userId, name: person.name, email: person.email, phone: person.phone, status: "WAITING", assignee: user.name, messages: { create: { fromStaff: true, authorName: user.name, body } } } })
  later(() => notify(person, "reply", { name: person.name, subject, message: body, code: "", status: "", link: `${env.appUrl}/account/messages/${made.id}` }))
  return { goTo: `/admin/inbox/${made.id}` }
})

export const replyToConversation = action("support", z.object({ id, body: zText("a message", 3000), isInternal: zFlag }), async ({ id, body, isInternal }, user) => {
  const c = await db.conversation.findUniqueOrThrow({ where: { id } })
  await db.message.create({ data: { conversationId: id, fromStaff: true, isInternal, authorName: user.name, body } })
  await db.conversation.update({ where: { id }, data: isInternal ? { lastMessageAt: new Date() } : { status: "WAITING", lastMessageAt: new Date(), assignee: c.assignee ?? user.name } })
  if (!isInternal) later(() => notify(c, "reply", { name: c.name, subject: c.subject, message: body, code: "", status: "", link: c.userId ? `${env.appUrl}/account/messages/${id}` : env.appUrl }))
})

export const updateConversation = action("support", z.object({ id, status: z.enum(["OPEN", "WAITING", "CLOSED"]).optional(), take: z.boolean().optional() }), async ({ id, status, take }, user) => {
  await db.conversation.update({ where: { id }, data: { status, assignee: take ? user.name : undefined } })
})

// ── Questions and reviews ────────────────────────────────────────────

export const answerQuestion = action("support", z.object({ id, answer: zText("an answer", 1500) }), async ({ id, answer }, user) => {
  await db.question.update({ where: { id }, data: { answer, answeredBy: user.name, answeredAt: new Date() } })
})
export const deleteQuestion = action("support", z.object({ id }), async ({ id }, user) => {
  const q = await db.question.delete({ where: { id } })
  await audit(user, "deleted", "question", id, q.body)
})

async function refreshRating(tx: Tx, productId: string) {
  const { _avg, _count } = await tx.review.aggregate({ where: { productId, status: "PUBLISHED" }, _avg: { rating: true }, _count: true })
  await tx.product.update({ where: { id: productId }, data: { ratingAvg: _avg.rating ?? 0, ratingCount: _count } })
}
export const moderateReview = action("support", z.object({ id, status: z.enum(["PUBLISHED", "HIDDEN"]) }), async ({ id, status }, user) => {
  await db.$transaction(async (tx) => { const r = await tx.review.update({ where: { id }, data: { status } }); await refreshRating(tx, r.productId) })
  await audit(user, status === "PUBLISHED" ? "published" : "hid", "review", id, "")
})
export const replyToReview = action("support", z.object({ id, reply: zOptional(1000) }), async ({ id, reply }) => { await db.review.update({ where: { id }, data: { reply: reply || null } }) })

// ── Sellers ──────────────────────────────────────────────────────────

export const saveSellerTerms = action("sellers", z.object({ id, commissionBps: zPercentOptional }), async ({ id, commissionBps }, user) => {
  const s = await db.seller.update({ where: { id }, data: { commissionBps } })
  await audit(user, "changed", "seller", id, `${s.name}: commission ${commissionBps == null ? "back to normal" : `${commissionBps / 100}%`}`)
})
export const adjustSellerBalance = action("payments", z.object({ id, how: z.enum(["ADD", "TAKE"]), amount: zMoney, note: zText("a reason", 200) }), async ({ id, how, amount, note }, user) => {
  await db.sellerEntry.create({ data: { sellerId: id, type: "ADJUSTMENT", amount: how === "ADD" ? amount : -amount, note } })
  await audit(user, "changed", "seller balance", id, `${how === "ADD" ? "" : "-"}${money(amount)}: ${note}`)
})
