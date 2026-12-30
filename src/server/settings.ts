import { cache } from "react"
import { z } from "zod"
import { db } from "./db"
import { decrypt, encrypt } from "./crypto"

const text = (fallback = "") => z.string().trim().max(2000).default(fallback)
const flag = (fallback: boolean) => z.boolean().default(fallback)
const whole = (fallback: number, max = 1_000_000_000) => z.number().int().min(0).max(max).default(fallback)

export const SETTINGS = {
  shop: z.object({
    name: text("Vendora"),
    tagline: text("Parts, tools and printers for people who build things"),
    supportPhone: text(), supportEmail: text(), whatsappNumber: text(), address: text(), hours: text(),
    announcement: text(),
    brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #FFC61A").default("#FFC61A"),
    facebook: text(), instagram: text(), youtube: text(), invoiceNote: text(),
  }),
  checkout: z.object({
    guestCheckout: flag(false), minOrder: whole(0), codEnabled: flag(true), codMaxOrder: whole(3_000_000),
    manualEnabled: flag(false), manualInstructions: text(), unpaidMinutes: whole(60, 10080), walletEnabled: flag(true),
  }),
  tax: z.object({ enabled: flag(false), rateBps: whole(0, 10000), inclusive: flag(true) }),
  returns: z.object({ enabled: flag(true), windowDays: whole(7, 365) }),
  sellers: z.object({ applicationsOpen: flag(true), commissionBps: whole(1000, 10000), reviewProducts: flag(true), minPayout: whole(50_000) }),
  referral: z.object({ enabled: flag(false), rewardBps: whole(200, 10000) }),
  bkash: z.object({ enabled: flag(false), live: flag(false), appKey: text(), appSecret: text(), username: text(), password: text() }),
  sslcommerz: z.object({ enabled: flag(false), live: flag(false), storeId: text(), storePassword: text() }),
  email: z.object({ enabled: flag(false), host: text(), port: whole(587, 65535), user: text(), password: text(), from: text() }),
  sms: z.object({
    enabled: flag(false), provider: z.enum(["bulksmsbd", "alpha", "twilio"]).default("bulksmsbd"),
    apiKey: text(), senderId: text(), accountSid: text(), authToken: text(),
  }),
  whatsapp: z.object({
    enabled: flag(false), phoneNumberId: text(), accessToken: text(), apiVersion: text("v23.0"),
    orderTemplate: text("order_received"), statusTemplate: text("order_update"), language: text("en"),
  }),
  google: z.object({ enabled: flag(false), clientId: text(), clientSecret: text() }),
}

export type SettingsKey = keyof typeof SETTINGS
export type Settings = { [K in SettingsKey]: z.output<(typeof SETTINGS)[K]> }

/** Encrypted in the database and never sent back to the browser. */
export const SECRETS: Partial<Record<SettingsKey, string[]>> = {
  bkash: ["appSecret", "password"], sslcommerz: ["storePassword"], email: ["password"],
  sms: ["apiKey", "authToken"], whatsapp: ["accessToken"], google: ["clientSecret"],
}

/** Services with a password of their own. They carry sign-in codes and money, so only owners may touch them. */
export const isService = (key: string) => Object.hasOwn(SECRETS, key)

export const getSettings = cache(async (): Promise<Settings> => {
  const rows = new Map((await db.setting.findMany()).map((r) => [r.key, r.value]))
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(SETTINGS) as SettingsKey[]) {
    const raw = JSON.parse(rows.get(key) ?? "{}") as Record<string, unknown>
    for (const field of SECRETS[key] ?? []) if (raw[field]) raw[field] = decrypt(String(raw[field]))
    const parsed = SETTINGS[key].safeParse(raw)
    out[key] = parsed.success ? parsed.data : SETTINGS[key].parse({})
  }
  return out as Settings
})

/** Blank secrets mean "keep the saved one". */
export async function saveSettings(key: SettingsKey, value: Record<string, unknown>): Promise<void> {
  const clean = SETTINGS[key].parse(value) as Record<string, unknown>
  const saved = JSON.parse((await db.setting.findUnique({ where: { key } }))?.value ?? "{}") as Record<string, unknown>
  for (const field of SECRETS[key] ?? []) clean[field] = clean[field] ? encrypt(String(clean[field])) : (saved[field] ?? "")
  const json = JSON.stringify(clean)
  await db.setting.upsert({ where: { key }, create: { key, value: json }, update: { value: json } })
}

/** Same settings with secrets blanked, plus which of them are filled in. Safe for the admin form. */
export async function settingsForForm(key: SettingsKey) {
  const values = { ...(await getSettings())[key] } as Record<string, unknown>
  const saved = (SECRETS[key] ?? []).filter((f) => values[f])
  for (const field of SECRETS[key] ?? []) values[field] = ""
  return { values, saved }
}
