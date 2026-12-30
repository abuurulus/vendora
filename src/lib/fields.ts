import { z } from "zod"
import { normalizePhone, toMinor } from "./format"

/** Form field rules shared by every form. Messages are written for the person filling it in. */
export const zText = (what: string, max = 200) => z.string().trim().min(1, `Enter ${what}.`).max(max, `Keep this under ${max} characters.`)
export const zOptional = (max = 200) => z.string().trim().max(max, `Keep this under ${max} characters.`).default("")
export const zEmail = z.string().trim().toLowerCase().pipe(z.email("Enter an email address like name@example.com."))
export const zEmailOptional = z.string().trim().toLowerCase().refine((v) => !v || z.email().safeParse(v).success, "Enter an email address like name@example.com.").default("")
export const zPassword = z.string().min(10, "Use at least 10 characters.").max(200)
export const zFlag = z.boolean().default(false)

const fail = (ctx: z.RefinementCtx, message: string) => {
  ctx.addIssue({ code: "custom", message })
  return z.NEVER
}
export const zPhone = z.string().transform((v, ctx) => normalizePhone(v) ?? fail(ctx, "Enter a mobile number like 01712-345678."))
export const zPhoneOptional = z.string().default("").transform((v, ctx) => (v.trim() ? (normalizePhone(v) ?? fail(ctx, "Enter a mobile number like 01712-345678.")) : null))

/** Text in taka to poisha. */
export const zMoney = z.coerce.string().transform((v, ctx) => toMinor(v) ?? fail(ctx, "Enter an amount like 1250 or 1250.50."))
export const zMoneyOptional = z.coerce.string().default("").transform((v, ctx) => (v.trim() ? (toMinor(v) ?? fail(ctx, "Enter an amount like 1250 or 1250.50.")) : null))
/** "12.5" to 1250 basis points. */
export const zPercent = z.coerce.string().transform((v, ctx) => {
  const n = Number(v.trim() || NaN)
  return n >= 0 && n <= 100 ? Math.round(n * 100) : fail(ctx, "Enter a percentage from 0 to 100.")
})
export const zPercentOptional = z.coerce.string().default("").transform((v, ctx) => {
  if (!v.trim()) return null
  const n = Number(v)
  return n >= 0 && n <= 100 ? Math.round(n * 100) : fail(ctx, "Enter a percentage from 0 to 100.")
})
export const zWhole = (min = 0, max = 1_000_000) => z.coerce.number("Enter a whole number.").int("Enter a whole number.").min(min, `Enter ${min} or more.`).max(max, `Enter ${max} or less.`)
export const zWholeOptional = (min = 0, max = 1_000_000) =>
  z.coerce.string().default("").transform((v, ctx) => {
    if (!v.trim()) return null
    const n = Number(v)
    return Number.isInteger(n) && n >= min && n <= max ? n : fail(ctx, `Enter a whole number from ${min} to ${max}.`)
  })
/** Value of a datetime-local input, read as Dhaka time. */
export const zDateOptional = z.string().default("").transform((v, ctx) => {
  if (!v) return null
  const date = new Date(`${v.length === 10 ? `${v}T00:00` : v}:00+06:00`)
  return Number.isNaN(date.getTime()) ? fail(ctx, "Enter a valid date.") : date
})
export const dateInput = (d: Date | null | undefined) => (d ? new Date(new Date(d).getTime() + 6 * 3600_000).toISOString().slice(0, 16) : "")
