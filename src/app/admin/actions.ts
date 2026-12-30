"use server"

import { z } from "zod"
import { zEmail, zText } from "@/lib/fields"
import { action, audit } from "@/server/action"
import { can, endAllSessions } from "@/server/auth"
import { hashPassword, randomToken } from "@/server/crypto"
import { db } from "@/server/db"
import { UserError } from "@/server/errors"
import { readFields } from "@/server/fields"
import { sendEmail, sendSms, sendWhatsapp } from "@/server/notify"
import { RESOURCES } from "@/server/resources"
import { SETTING_PAGES } from "@/server/setting-fields"
import { getSettings, isService, saveSettings, SETTINGS, type SettingsKey } from "@/server/settings"

const ref = { resource: z.string(), id: z.string().nullish() }

export const saveRecord = action("staff", z.looseObject(ref), async ({ resource, id, ...raw }, user) => {
  const r = Object.hasOwn(RESOURCES, resource) ? RESOURCES[resource] : null
  if (!r || !can(user, r.permission)) throw new UserError("Your account does not have access to do this.")
  if (!id && r.canAdd === false) throw new UserError("New ones cannot be added here.")
  const data = readFields(await r.fields(id ?? null), raw)
  await r.prepare?.(data, id ?? null)
  const row = id ? await r.table().update({ where: { id }, data }) : await r.table().create({ data })
  await audit(user, id ? "changed" : "added", r.one, row.id, r.name(row))
})

export const deleteRecord = action("staff", z.object({ resource: z.string(), id: z.string() }), async ({ resource, id }, user) => {
  const r = Object.hasOwn(RESOURCES, resource) ? RESOURCES[resource] : null
  if (!r || !can(user, r.permission)) throw new UserError("Your account does not have access to do this.")
  const row = await r.table().delete({ where: { id } })
  await audit(user, "deleted", r.one, id, r.name(row))
})

// ── Settings ─────────────────────────────────────────────────────────

const isSection = (key: string): key is SettingsKey => Object.hasOwn(SETTINGS, key)

export const saveSection = action("settings", z.looseObject({ section: z.string() }), async ({ section, ...raw }, user) => {
  if (!isSection(section)) throw new UserError("That settings page does not exist.")
  if (isService(section) && !can(user, "admin")) throw new UserError("Only an owner can change this service.")
  const values = readFields(SETTING_PAGES[section].fields, raw)
  for (const [k, v] of Object.entries(values)) if (v == null) values[k] = ""
  await saveSettings(section, values)
  await audit(user, "changed", "settings", section, SETTING_PAGES[section].title)
})

export const sendTest = action("admin", z.object({ channel: z.enum(["email", "sms", "whatsapp"]), to: zText("where to send it", 120) }), async ({ channel, to }, user) => {
  const s = await getSettings()
  if (!s[channel].enabled) throw new UserError("Switch it on and save first.")
  const text = `This is a test message from ${s.shop.name}.`
  const phone = to.replace(/\D/g, "").replace(/^0/, "880")
  const ok = channel === "email" ? await sendEmail(zEmail.parse(to), "Test message", text, "test") : channel === "sms" ? await sendSms(phone, text, "test") : await sendWhatsapp(phone, s.whatsapp.statusTemplate, [user.name, "VD-TEST", "a test"], "test")
  if (!ok) {
    const last = await db.messageLog.findFirst({ where: { template: "test" }, orderBy: { createdAt: "desc" } })
    throw new UserError(`It was not sent. ${last?.error ?? "Check the settings above."}`)
  }
})

// ── Staff ────────────────────────────────────────────────────────────

export const addStaff = action("admin", z.object({ name: zText("a name", 80), email: zEmail, role: z.string() }), async ({ name, email, role }, user) => {
  const existing = await db.user.findUnique({ where: { email } })
  if (existing && existing.role !== "CUSTOMER") throw new UserError("That person already has another role. Change it in the list.", { email: "Already on the team or a seller" })
  const access = role === "ADMIN" || role === "RIDER" ? { role, staffRoleId: null } : { role: "STAFF", staffRoleId: role }
  // An account that never proved this address may belong to anybody. None of its ways to sign in come along.
  const password = existing?.emailVerifiedAt ? null : randomToken().slice(0, 14)
  const data = { ...access, ...(password ? { passwordHash: await hashPassword(password), phone: null, phoneVerifiedAt: null, googleId: null } : {}) }
  const person = existing ? await db.user.update({ where: { email }, data }) : await db.user.create({ data: { name, email, ...data } })
  if (existing) await endAllSessions(existing.id)
  await audit(user, "added", "staff", person.id, `${person.name} (${email})`)
  return { password }
})

export const changeStaff = action("admin", z.object({ id: z.string(), role: z.string() }), async ({ id, role }, user) => {
  if (id === user.id) throw new UserError("You cannot change your own access. Ask another owner.")
  const access = ["ADMIN", "RIDER", "CUSTOMER"].includes(role) ? { role, staffRoleId: null } : { role: "STAFF", staffRoleId: role }
  const person = await db.user.update({ where: { id }, data: access })
  await endAllSessions(id)
  await audit(user, "changed", "staff", id, `${person.name}: ${access.role}`)
})

/** For a colleague who forgot theirs, in shops that cannot send codes. */
export const resetStaffPassword = action("admin", z.object({ id: z.string() }), async ({ id }, user) => {
  const password = randomToken().slice(0, 14)
  const person = await db.user.update({ where: { id, role: { in: ["ADMIN", "STAFF", "RIDER"] } }, data: { passwordHash: await hashPassword(password) } })
  await endAllSessions(id)
  await audit(user, "changed", "password", id, person.name)
  return { password }
})
