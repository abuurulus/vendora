"use server"

import { z } from "zod"
import { DISTRICTS } from "@/lib/constants"
import { zEmailOptional, zFlag, zOptional, zPassword, zPhone, zPhoneOptional, zText } from "@/lib/fields"
import { slugify } from "@/lib/format"
import { action, publicAction } from "@/server/action"
import { askPassword, codeLogin, confirmAddress, passwordLogin, register, resetPassword, sendCode } from "@/server/account"
import { endAllSessions, endSession } from "@/server/auth"
import { hashPassword } from "@/server/crypto"
import { db } from "@/server/db"
import { UserError } from "@/server/errors"
import { publish } from "@/server/events"
import { rateLimit } from "@/server/rate-limit"
import { getSettings } from "@/server/settings"

const login = z.string().trim().min(5, "Enter your email address or mobile number.").max(120)
const next = z.string().max(300).optional()
const code = z.string().trim().regex(/^\d{6}$/, "Enter the 6 digits.")
const codeOnceAsked = z.string().trim().max(10).default("")

export const loginAction = publicAction(z.object({ login, password: z.string().min(1, "Enter your password.").max(200), next }), (v) => passwordLogin(v.login, v.password, v.next))
export const staffLoginAction = publicAction(z.object({ login, password: z.string().min(1, "Enter your password.").max(200), next }), (v) => passwordLogin(v.login, v.password, v.next, true))
export const registerAction = publicAction(
  z.object({ name: zText("your name", 80), login: login.refine((v) => z.email().safeParse(v).success || /^\+?[\d\s-]{10,}$/.test(v), "Enter an email address or a mobile number."), password: zPassword, code: codeOnceAsked, marketingOptIn: zFlag, referral: z.string().max(20).optional(), next }),
  (v) => register(v),
)
export const sendCodeAction = publicAction(z.object({ login, purpose: z.enum(["LOGIN", "RESET"]) }), (v) => sendCode(v.login, v.purpose))
export const codeLoginAction = publicAction(z.object({ login, code, next }), (v) => codeLogin(v.login, v.code, v.next))
export const resetAction = publicAction(z.object({ login, code, password: zPassword }), (v) => resetPassword(v.login, v.code, v.password))
export const logoutAction = publicAction(z.object({}), async () => {
  await endSession()
  return { goTo: "/" }
})

// ── Account ──────────────────────────────────────────────────────────

export const saveProfile = action("user", z.object({ name: zText("your name", 80), email: zEmailOptional, phone: zPhoneOptional, marketingOptIn: zFlag, current: z.string().max(200).default(""), code: codeOnceAsked }), async (v, user) => {
  if (!v.email && !v.phone) throw new UserError("Keep an email address or a mobile number, so you can sign in.", { email: "Enter one of the two", phone: "Enter one of the two" })
  const me = await db.user.findUniqueOrThrow({ where: { id: user.id } })
  const [email, phone] = [v.email || null, v.phone]
  const [newEmail, newPhone] = [email !== me.email, phone !== me.phone]
  if (newEmail || newPhone) await askPassword(me, v.current)
  if (newEmail && email && newPhone && phone) throw new UserError("Change one at a time: first the email address, then the number.")
  const others = { NOT: { id: me.id } }
  if (newEmail && email && (await db.user.count({ where: { email, ...others } }))) throw new UserError("Another account uses this email address.", { email: "Used by another account" })
  if (newPhone && phone && (await db.user.count({ where: { phone, ...others } }))) throw new UserError("Another account uses this number.", { phone: "Used by another account" })
  const confirmed = newEmail && email ? await confirmAddress({ email }, v.code) : newPhone && phone ? await confirmAddress({ phone }, v.code) : null
  await db.user.update({
    where: { id: me.id },
    data: { name: v.name, email, phone, marketingOptIn: v.marketingOptIn, ...(newEmail ? { emailVerifiedAt: confirmed } : {}), ...(newPhone ? { phoneVerifiedAt: confirmed } : {}) },
  })
  if (v.email) await db.subscriber.updateMany({ where: { email: v.email }, data: { isActive: v.marketingOptIn } })
})
export const changePassword = action("user", z.object({ current: z.string().max(200).default(""), password: zPassword }), async ({ current, password }, user) => {
  await askPassword(await db.user.findUniqueOrThrow({ where: { id: user.id } }), current)
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } })
  await endAllSessions(user.id, true)
})
export const signOutEverywhere = action("user", z.object({}), async (_, user) => endAllSessions(user.id, true))

const address = z.object({ id: z.string().optional(), label: zText("a short name such as Home", 30), name: zText("the receiver's name", 80), phone: zPhone, line1: zText("the house and road", 200), area: zText("the area or upazila", 80), district: z.enum(DISTRICTS, "Choose a district."), isDefault: zFlag })
export const saveAddress = action("user", address, async ({ id, ...data }, user) => {
  if (data.isDefault) await db.address.updateMany({ where: { userId: user.id }, data: { isDefault: false } })
  if (id) await db.address.updateMany({ where: { id, userId: user.id }, data })
  else if ((await db.address.count({ where: { userId: user.id } })) >= 20) throw new UserError("You have 20 saved addresses. Delete one first.")
  else await db.address.create({ data: { ...data, userId: user.id } })
})
export const deleteAddress = action("user", z.object({ id: z.string() }), async ({ id }, user) => {
  await db.address.deleteMany({ where: { id, userId: user.id } })
})

export const replyMessage = action("user", z.object({ id: z.string(), body: zText("a message", 3000) }), async ({ id, body }, user) => {
  await rateLimit(`reply:${user.id}`, 30, 3600)
  const conversation = await db.conversation.findFirst({ where: { id, userId: user.id } })
  if (!conversation) throw new UserError("We could not find that conversation.")
  await db.message.create({ data: { conversationId: id, fromStaff: false, authorName: user.name, body } })
  await db.conversation.update({ where: { id }, data: { status: "OPEN", lastMessageAt: new Date() } })
  publish("staff", { type: "message", title: `${user.name} replied`, href: `/admin/inbox/${id}` })
})

export const applyToSell = action(
  "user",
  z.object({ name: zText("your shop's name", 60), about: zText("what you sell", 600), phone: zPhone, address: zText("your address", 200), district: z.enum(DISTRICTS, "Choose a district."), tradeLicense: zOptional(60), payoutMethod: z.enum(["BKASH", "NAGAD", "BANK"]), payoutAccount: zText("the account number for payouts", 120) }),
  async (v, user) => {
    if (!(await getSettings()).sellers.applicationsOpen) throw new UserError("We are not taking new sellers at the moment.")
    if (user.seller && user.seller.status !== "REJECTED") throw new UserError("You have already applied.")
    if (user.role !== "CUSTOMER" && user.role !== "SELLER") throw new UserError("Use a customer account to apply.")
    let slug = slugify(v.name) || "shop"
    if (await db.seller.findFirst({ where: { slug, NOT: { userId: user.id } } })) slug = `${slug}-${user.id.slice(-4)}`
    const data = { ...v, slug, email: user.email, status: "PENDING" }
    await db.seller.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data })
    publish("staff", { type: "seller", title: `${v.name} applied to sell`, href: "/admin/sellers?status=PENDING" })
  },
)
