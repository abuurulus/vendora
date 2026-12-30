/** Reads quoted CSV, with either commas or semicolons (Excel uses semicolons in some countries). */
export function parseCsv(text: string): Record<string, string>[] {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
  const first = clean.slice(0, clean.indexOf("\n") + 1 || undefined)
  const separator = first.split(";").length > first.split(",").length ? ";" : ","
  const rows: string[][] = [[""]]
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]
    const row = rows[rows.length - 1]
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { row[row.length - 1] += '"'; i++ }
      else if (c === '"') quoted = false
      else row[row.length - 1] += c
    } else if (c === '"' && row[row.length - 1] === "") quoted = true
    else if (c === separator) row.push("")
    else if (c === "\n") rows.push([""])
    else row[row.length - 1] += c
  }
  const [head, ...body] = rows
  const names = head.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"))
  return body.filter((r) => r.some((v) => v.trim())).map((r) => Object.fromEntries(names.map((n, i) => [n, (r[i] ?? "").trim().replace(/^'(?=[=+\-@])/, "")])))
}

type Cell = string | number | null | undefined
/** Text starting with = + - @ gets an apostrophe in front, because spreadsheets would run it as a formula. */
const cell = (v: Cell) => {
  if (v == null) return ""
  const text = typeof v === "number" ? String(v) : /^[=+\-@\t]/.test(v) ? `'${v}` : v
  return /[",;\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}
/** The mark in front makes Excel read Bangla correctly. */
export const toCsv = (head: string[], rows: Cell[][]) => `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`
