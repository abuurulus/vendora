import { z } from "zod"
import { zDateOptional, zEmailOptional, zMoney, zMoneyOptional, zOptional, zPercent, zPercentOptional, zPhone, zPhoneOptional, zText, zWhole, zWholeOptional } from "@/lib/fields"
import { slugify } from "@/lib/format"
import type { FieldDef } from "@/lib/field-def"
import { UserError } from "./errors"

export const IMAGE = /^\/(media|demo)\/[\w./-]+$/

function rule(f: FieldDef): z.ZodType {
  const what = f.label.toLowerCase()
  switch (f.kind) {
    case "flag": return z.boolean().default(false)
    case "money": return f.required ? zMoney : zMoneyOptional
    case "percent": return f.required ? zPercent : zPercentOptional
    case "number": return f.required ? zWhole(f.min ?? 0, f.max) : zWholeOptional(f.min ?? 0, f.max)
    case "date": return zDateOptional.refine((d) => !f.required || d, "Choose a date.")
    case "slug": return zOptional(80).transform(slugify)
    case "phone": return f.required ? zPhone : zPhoneOptional
    case "email": return zEmailOptional.refine((v) => !f.required || v, "Enter an email address.")
    case "image": return zOptional(200).refine((v) => !v || IMAGE.test(v), "Upload the photo again.")
    case "select": return z.string().default("").refine((v) => f.options?.some((o) => o.value === v), "Choose one.")
    case "checklist": return z.array(z.string()).default([]).transform((list) => list.filter((v) => f.options?.some((o) => o.value === v)))
    default: return f.required ? zText(what, f.max ?? 200) : zOptional(f.max ?? (f.kind === "textarea" ? 20000 : 500))
  }
}

/** Checks submitted values against their field definitions. Anything not defined is ignored, so nothing extra can be written. */
export function readFields(defs: FieldDef[], raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const errors: Record<string, string> = {}
  for (const f of defs) {
    const result = rule(f).safeParse(raw[f.name])
    if (!result.success) errors[f.name] = raw[f.name] === undefined ? `Enter ${f.label.toLowerCase()}.` : result.error.issues[0].message
    else out[f.name] = f.nullable && result.data === "" ? null : result.data
  }
  const first = Object.values(errors)[0]
  if (first) throw new UserError(first, errors)
  return out
}
