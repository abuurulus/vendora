/** Joins class names, skipping anything falsy. */
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ")

const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Poisha to "৳1,25,000". Decimals appear only when the amount has them. */
export function money(minor: number): string {
  const taka = Math.abs(minor) / 100
  return `${minor < 0 ? "-" : ""}৳${minor % 100 === 0 ? whole.format(taka) : exact.format(taka)}`
}

/** "1,250.50" to 125050. Returns null when the text is not an amount. */
export function toMinor(input: string | number): number | null {
  const text = String(input).replace(/[৳,\s]/g, "")
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const [taka, poisha = ""] = text.split(".")
  return Number(taka) * 100 + Number(poisha.padEnd(2, "0"))
}

export const fromMinor = (minor: number | null | undefined) =>
  minor == null ? "" : minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2)

export const count = (n: number) => whole.format(n)
export const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`
export const percent = (bps: number) => `${Number((bps / 100).toFixed(2))}%`

export const discountPercent = (now: number, was?: number | null) =>
  was && was > now ? Math.round(((was - now) / was) * 100) : 0

const TZ = "Asia/Dhaka"
export const day = (d: Date | string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" }).format(new Date(d))
export const dayTime = (d: Date | string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d))
/** Calendar day in Dhaka as YYYY-MM-DD, used to group reports. */
export const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d)

/** Accepts 01712345678, +880 1712-345678 and similar. Returns 8801712345678 or null. */
export function normalizePhone(input: string): string | null {
  if (/[a-z@]/i.test(input)) return null // 01712345678@example.com is an email address
  const digits = input.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6)).replace(/\D/g, "").replace(/^00/, "")
  const local = digits.startsWith("880") ? digits.slice(2) : digits.length === 10 ? `0${digits}` : digits
  return /^01[3-9]\d{8}$/.test(local) ? `88${local}` : null
}
export const showPhone = (phone: string) => phone.replace(/^88(01\d{3})(\d{6})$/, "$1-$2")

export const slugify = (text: string) =>
  text.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80)

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  try {
    return text ? (JSON.parse(text) as T) : fallback
  } catch {
    return fallback
  }
}

const PAYOUT: Record<string, string> = { BKASH: "bKash", NAGAD: "Nagad", BANK: "Bank" }
/** "bKash 01700-000004" */
export const payoutTo = (method: string, account: string): string => `${PAYOUT[method] ?? method} ${/^8801\d{9}$/.test(account) ? showPhone(account) : account}`
