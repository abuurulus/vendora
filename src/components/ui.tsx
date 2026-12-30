import Link from "next/link"
import { PAYMENT_STATUS_LABEL, STATUS_LABEL } from "@/lib/constants"
import { cx } from "@/lib/format"

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="You are here" className="text-[0.9375rem] text-muted">
      <ol className="flex flex-wrap gap-x-2">
        {items.map((item, i) => (
          <li key={item.label} className="flex gap-x-2">
            {i > 0 && <span aria-hidden>/</span>}
            {item.href ? <Link href={item.href} className="hover:text-ink hover:underline">{item.label}</Link> : <span aria-current="page">{item.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  )
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="border-y border-line py-10">
      <h2 className="text-lg">{title}</h2>
      {children && <div className="mt-1 max-w-prose">{children}</div>}
    </div>
  )
}

/** Keeps the other filters in the address when one of them changes. */
export function withParams(base: string, current: Record<string, string | undefined>, change: Record<string, string | number | null>): string {
  const query = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...current, ...change })) if (v !== undefined && v !== null && v !== "") query.set(k, String(v))
  const text = query.toString()
  return text ? `${base}?${text}` : base
}

export function Pages({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null
  const shown = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages)
  return (
    <nav aria-label="Pages" className="mt-8 flex flex-wrap items-center gap-2">
      {page > 1 && <Link className="btn btn-line btn-sm" href={href(page - 1)} rel="prev">Previous</Link>}
      {shown.map((n, i) => (
        <span key={n} className="flex items-center gap-2">
          {i > 0 && n - shown[i - 1] > 1 && <span aria-hidden>…</span>}
          <Link href={href(n)} aria-current={n === page ? "page" : undefined} className={cx("btn btn-sm nums", n === page ? "btn-primary" : "btn-line")}>{n}</Link>
        </span>
      ))}
      {page < pages && <Link className="btn btn-line btn-sm" href={href(page + 1)} rel="next">Next</Link>}
    </nav>
  )
}

const TONE: Record<string, string> = {
  DELIVERED: "text-good", PAID: "text-good", ACTIVE: "text-good", PUBLISHED: "text-good", SUCCEEDED: "text-good", SENT: "text-good", REFUNDED: "text-muted", ARCHIVED: "text-muted", CLOSED: "text-muted", DRAFT: "text-muted", HIDDEN: "text-muted",
  CANCELLED: "text-bad", RETURNED: "text-bad", FAILED: "text-bad", REJECTED: "text-bad", SUSPENDED: "text-bad",
  PENDING: "text-warn", UNPAID: "text-warn", REVIEW: "text-warn", REQUESTED: "text-warn", OPEN: "text-warn",
}
/** Status as coloured text. The word carries the meaning, the colour only helps scanning. */
export function Status({ value, label }: { value: string; label?: string }) {
  const text = label ?? STATUS_LABEL[value] ?? PAYMENT_STATUS_LABEL[value] ?? value.charAt(0) + value.slice(1).toLowerCase()
  return <span className={cx("font-semibold whitespace-nowrap", TONE[value] ?? "text-ink")}>{text}</span>
}

/** Plain text with a few marks: ## heading, - list, **bold**, [link](/path). Never injects HTML. */
export function Prose({ text, className }: { text: string; className?: string }) {
  const inline = (line: string) =>
    line.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/).map((part, i) => {
      if (part.startsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>
      const link = /^\[([^\]]+)\]\((\/[^)]*|https?:\/\/[^)]*|mailto:[^)]*|tel:[^)]*)\)$/.exec(part)
      return link ? <a key={i} className="link" href={link[2]}>{link[1]}</a> : part
    })
  return (
    <div className={cx("prose max-w-[68ch]", className)}>
      {text.replace(/\r/g, "").split(/\n{2,}/).filter(Boolean).map((block, i) => {
        if (block.startsWith("## ")) return <h2 key={i}>{block.slice(3)}</h2>
        const lines = block.split("\n")
        if (lines.every((l) => l.startsWith("- "))) return <ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>
        return <p key={i}>{lines.map((l, j) => <span key={j}>{j > 0 && <br />}{inline(l)}</span>)}</p>
      })}
    </div>
  )
}
