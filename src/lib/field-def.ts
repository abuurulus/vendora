import { dateInput } from "./fields"
import { fromMinor, showPhone } from "./format"

/** One description of a field drives its input, its validation and how it is stored. */
export type FieldDef = {
  name: string; label: string
  kind: "text" | "textarea" | "slug" | "money" | "percent" | "number" | "flag" | "date" | "image" | "select" | "checklist" | "phone" | "email" | "secret" | "colour"
  required?: boolean; hint?: string; max?: number; min?: number; rows?: number; wide?: boolean
  /** Store an empty value as null. */
  nullable?: boolean
  options?: { value: string; label: string }[]
}

/** Database value to what the input shows. */
export function inputValue(f: FieldDef, value: unknown): string | boolean | string[] {
  if (f.kind === "flag") return Boolean(value)
  if (f.kind === "checklist") return Array.isArray(value) ? value : []
  if (value == null) return ""
  if (f.kind === "money") return fromMinor(value as number)
  if (f.kind === "percent") return String((value as number) / 100)
  if (f.kind === "date") return dateInput(value as Date)
  if (f.kind === "phone") return showPhone(String(value))
  return String(value)
}
