import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const web = vi.hoisted(() => ({ jar: new Map<string, string>(), ip: "10.0.0.1", codes: [] as { to: { email?: string; phone?: string }; code: string }[] }))
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (k: string) => (web.jar.has(k) ? { name: k, value: web.jar.get(k)! } : undefined), set: (k: string, v: string) => void web.jar.set(k, v),
    delete: (k: string | { name: string }) => void web.jar.delete(typeof k === "string" ? k : k.name),
  }),
  headers: async () => new Headers({ "user-agent": "test", "x-forwarded-for": web.ip }),
}))
vi.mock("@/server/notify", async (original) => ({
  ...(await original<typeof import("@/server/notify")>()),
  notify: async (to: { email?: string; phone?: string }, name: string, vars: { code: string }) => (name === "code" && web.codes.push({ to, code: vars.code }), true),
}))

import { codeLoginAction, loginAction, registerAction, resetAction, saveProfile, sendCodeAction } from "@/app/(shop)/account-actions"
import { addStaff, resetStaffPassword, saveRecord, saveSection, sendTest } from "@/app/admin/actions"
import { GET as googleCallback } from "@/app/api/auth/google/callback/route"
import { GET as live } from "@/app/api/live/[...channel]/route"
import { saveMyProduct } from "@/app/seller/actions"
import type { Permission } from "@/lib/constants"
import { normalizePhone } from "@/lib/format"
import { adoptGuestCart } from "@/server/cart"
import { hashPassword, randomToken, sha256 } from "@/server/crypto"
import { db } from "@/server/db"
import { publish } from "@/server/events"
import { getSettings, saveSettings } from "@/server/settings"
import { makeProduct, makeSeller, makeUser, unique } from "./helpers"

const PASSWORD = "a long enough one"
const newPhone = () => `88018${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`
const row = (id: string) => db.user.findUniqueOrThrow({ where: { id } })
const lastCode = () => web.codes.at(-1)!.code
const sendCodes = async (email: boolean, sms: boolean) => {
  await saveSettings("email", { enabled: email, host: "localhost", from: "shop@example.test" })
  await saveSettings("sms", { enabled: sms })
}
async function signInAs(userId: string) {
  const token = randomToken()
  await db.session.create({ data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 3600_000) } })
  web.jar.set("vendora_session", token)
}
async function colleague(permissions: Permission[]) {
  const role = await db.staffRole.create({ data: { name: unique("Role"), permissions: JSON.stringify(permissions) } })
  const user = await makeUser("STAFF")
  await db.user.update({ where: { id: user.id }, data: { staffRoleId: role.id } })
  await signInAs(user.id)
  return { user, role }
}

beforeEach(async () => {
  web.jar.clear()
  web.codes.length = 0
  web.ip = unique("ip")
  await sendCodes(false, false)
})

describe("signing in at checkout", () => {
  it("keeps the order the visitor just saw, and what was already in the account's cart", async () => {
    const [user, same, older, picked] = await Promise.all([makeUser(), makeProduct(), makeProduct(), makeProduct()])
    const token = randomToken()
    await db.cart.create({ data: { tokenHash: unique("cart"), userId: user.id, items: { create: [{ productId: same.id, qty: 1 }, { productId: older.id, qty: 2 }] } } })
    await db.cart.create({ data: { tokenHash: sha256(token), couponCode: "TENOFF", items: { create: [{ productId: same.id, qty: 5 }, { productId: picked.id, qty: 1 }] } } })
    web.jar.set("vendora_cart", token)
    await adoptGuestCart(user.id)
    const cart = await db.cart.findUniqueOrThrow({ where: { userId: user.id }, include: { items: true } })
    expect(Object.fromEntries(cart.items.map((i) => [i.productId, i.qty]))).toEqual({ [same.id]: 5, [older.id]: 2, [picked.id]: 1 })
    expect(cart.couponCode).toBe("TENOFF")
    expect(await db.cart.count({ where: { tokenHash: sha256(token) } })).toBe(0)
  })
})

describe("staff who may change shop settings", () => {
  it("cannot reach the services that carry sign-in codes and money, nor widen their own role", async () => {
    const { role } = await colleague(["settings"])
    expect(await saveSection({ section: "returns", enabled: true, windowDays: "14" })).toMatchObject({ ok: true })
    for (const section of ["email", "sms", "whatsapp", "google", "bkash", "sslcommerz"]) expect(await saveSection({ section, enabled: true, host: "evil.example" })).toMatchObject({ ok: false })
    expect(await sendTest({ channel: "email", to: "me@evil.example" })).toMatchObject({ ok: false })
    expect(await saveRecord({ resource: "roles", id: role.id, name: "Mine", permissions: ["payments"] })).toMatchObject({ ok: false })
    expect((await getSettings()).email.host).toBe("localhost")
  })

  it("only hear about what they may open", async () => {
    await colleague(["support"])
    const abort = new AbortController()
    const response = await live(new NextRequest("http://localhost/api/live/staff", { signal: abort.signal }), { params: Promise.resolve({ channel: ["staff"] }) })
    const reader = response.body!.getReader()
    await reader.read() // the first line only sets the retry time
    publish("staff", { type: "order", title: "New order, 5,000 taka" })
    publish("staff", { type: "payment", title: "A payout" })
    publish("staff", { type: "message", title: "Message from Rahim" })
    expect(new TextDecoder().decode((await reader.read()).value)).toContain("Message from Rahim")
    abort.abort()
  })
})

describe("owners adding colleagues", () => {
  it("does not let whoever registered the address first keep their password", async () => {
    await signInAs((await makeUser("ADMIN")).id)
    const squatter = await db.user.create({ data: { name: "Squatter", email: `${unique("new")}@example.test`, phone: newPhone(), googleId: unique("google"), passwordHash: await hashPassword(PASSWORD) } })
    const added = await addStaff({ name: "New hire", email: squatter.email!, role: "ADMIN" })
    expect(added).toMatchObject({ ok: true, data: { password: expect.any(String) } })
    expect(await row(squatter.id)).toMatchObject({ role: "ADMIN", phone: null, googleId: null })
    web.jar.clear()
    expect(await loginAction({ login: squatter.email!, password: PASSWORD })).toMatchObject({ ok: false })
  })

  it("can give a colleague a new password", async () => {
    await signInAs((await makeUser("ADMIN")).id)
    const person = await makeUser("STAFF")
    const done = await resetStaffPassword({ id: person.id })
    web.jar.clear()
    expect(done.ok && (await loginAction({ login: person.email!, password: (done.data as { password: string }).password }))).toMatchObject({ ok: true, data: { goTo: "/admin" } })
    await signInAs((await makeUser("ADMIN")).id)
    expect(await resetStaffPassword({ id: (await makeUser()).id })).toMatchObject({ ok: false })
  })
})

describe("proving an address", () => {
  it("reads an email address as an email address, whatever digits it holds", () => {
    expect(normalizePhone("01712345678@example.test")).toBeNull()
    expect(normalizePhone("+880 1712-345678")).toBe("8801712345678")
    expect(normalizePhone("০১৭১২৩৪৫৬৭৮")).toBe("8801712345678")
  })

  it("creates an account only after the code from the message was typed in", async () => {
    await sendCodes(true, false)
    const login = `${unique("me")}@example.test`
    const form = { name: "Me", login, password: PASSWORD, marketingOptIn: false }
    expect(await registerAction(form)).toMatchObject({ ok: false, fields: { code: expect.stringContaining(login) } })
    expect(await db.user.count({ where: { email: login } })).toBe(0)
    expect(await registerAction({ ...form, code: "000000" })).toMatchObject({ ok: false })
    expect(await registerAction({ ...form, code: lastCode() })).toMatchObject({ ok: true })
    expect((await db.user.findUniqueOrThrow({ where: { email: login } })).emailVerifiedAt).not.toBeNull()
  })

  it("asks for the password and a code before an account gets a new number", async () => {
    await sendCodes(false, true)
    const [me, phone] = [await makeUser(), newPhone()]
    await db.user.update({ where: { id: me.id }, data: { passwordHash: await hashPassword(PASSWORD), emailVerifiedAt: new Date() } })
    await signInAs(me.id)
    const form = { name: me.name, email: me.email!, phone, marketingOptIn: false }
    expect(await saveProfile(form)).toMatchObject({ ok: false, fields: { current: expect.any(String) } })
    expect(await saveProfile({ ...form, current: PASSWORD })).toMatchObject({ ok: false, fields: { code: expect.any(String) } })
    expect((await row(me.id)).phone).toBeNull()
    expect(await saveProfile({ ...form, current: PASSWORD, code: lastCode() })).toMatchObject({ ok: true })
    expect((await row(me.id)).phoneVerifiedAt).not.toBeNull()
    expect(await saveProfile({ ...form, name: "New name" })).toMatchObject({ ok: true })
  })

  it("hands an account that was opened in somebody's name to the person who proves the address", async () => {
    await sendCodes(true, true)
    const email = `${unique("victim")}@example.test`
    const account = await db.user.create({ data: { name: "Attacker", email, phone: newPhone(), passwordHash: await hashPassword(PASSWORD) } })
    await sendCodeAction({ login: email, purpose: "LOGIN" })
    expect(await codeLoginAction({ login: email, code: lastCode() })).toMatchObject({ ok: true })
    expect(await row(account.id)).toMatchObject({ passwordHash: null, phone: null })
  })

  it("lets the owner of a confirmed address sign in with a code and choose a new password", async () => {
    await sendCodes(true, false)
    const email = `${unique("mine")}@example.test`
    const me = await db.user.create({ data: { name: "Me", email, emailVerifiedAt: new Date(), phone: newPhone(), passwordHash: await hashPassword(PASSWORD) } })
    await sendCodeAction({ login: email, purpose: "LOGIN" })
    expect(await codeLoginAction({ login: email, code: lastCode() })).toMatchObject({ ok: true })
    expect(await row(me.id)).toMatchObject({ phone: me.phone, passwordHash: me.passwordHash })
    await sendCodeAction({ login: email, purpose: "RESET" })
    expect(await resetAction({ login: email, code: lastCode(), password: "another long one" })).toMatchObject({ ok: true })
    expect(await loginAction({ login: email, password: "another long one" })).toMatchObject({ ok: true })
  })

  it("does not open a proven account through a number that was only typed in", async () => {
    await sendCodes(true, true)
    const phone = newPhone()
    await db.user.create({ data: { name: "Owner", email: `${unique("own")}@example.test`, emailVerifiedAt: new Date(), phone } })
    await sendCodeAction({ login: phone, purpose: "RESET" })
    expect(web.codes).toHaveLength(0)
    expect(await resetAction({ login: phone, code: "123456", password: PASSWORD })).toMatchObject({ ok: false })
  })

  it("never links a Google account to an account that somebody else can still open", async () => {
    await saveSettings("google", { enabled: true, clientId: "id", clientSecret: "secret" })
    const enter = async (email: string) => {
      const sub = unique("sub")
      web.jar.clear()
      web.jar.set("g_state", "s")
      vi.stubGlobal("fetch", async (url: string) => Response.json(url.includes("token") ? { access_token: "t" } : { sub, email, email_verified: true, name: "Real Owner" }))
      await googleCallback(new NextRequest("http://localhost:3000/api/auth/google/callback?state=s&code=c"))
      vi.unstubAllGlobals()
      return db.user.findUniqueOrThrow({ where: { googleId: sub } })
    }
    const opened = await db.user.create({ data: { name: "Attacker", email: `${unique("v")}@example.test`, phone: newPhone(), passwordHash: await hashPassword(PASSWORD) } })
    expect(await enter(opened.email!)).toMatchObject({ id: opened.id, phone: null, passwordHash: null })

    const typed = await db.user.create({ data: { name: "Attacker", email: `${unique("v")}@example.test`, phone: newPhone(), phoneVerifiedAt: new Date() } })
    const mine = await enter(typed.email!)
    expect(mine.id).not.toBe(typed.id)
    expect(await row(typed.id)).toMatchObject({ email: null, phone: typed.phone })
  })
})

describe("sellers", () => {
  it("sends every visible change of an approved product back to the shop", async () => {
    await saveSettings("sellers", { reviewProducts: true })
    const seller = await makeSeller()
    const p = await makeProduct({ sellerId: seller.id })
    await signInAs(seller.userId)
    const form = { id: p.id, name: p.name, slug: p.slug, sku: p.sku, summary: "", description: "", categoryId: p.categoryId, brandId: "", status: "ACTIVE" as const, price: "100", compareAtPrice: "", stock: "", lowStockAt: "5", minQty: "1", unit: "pc", warrantyMonths: "0", metaTitle: "", metaDescription: "", images: [], specs: [], variants: [], tiers: [] }
    const status = async () => (await db.product.findUniqueOrThrow({ where: { id: p.id } })).status
    expect(await saveMyProduct({ ...form, price: "95" })).toMatchObject({ ok: true })
    expect(await status()).toBe("ACTIVE")
    for (const change of [{ specs: [{ label: "Battery", value: "Invented" }] }, { metaTitle: "Official Samsung" }, { variants: [{ id: "", name: "Fake", sku: unique("x"), price: "", stock: "" }] }]) {
      await db.product.update({ where: { id: p.id }, data: { status: "ACTIVE" } })
      expect(await saveMyProduct({ ...form, ...change })).toMatchObject({ ok: true })
      expect(await status()).toBe("REVIEW")
    }
    await saveMyProduct({ ...form, slug: "somebody-elses-address" })
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).slug).toBe(p.slug)
  })
})
