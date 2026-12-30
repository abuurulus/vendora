import Link from "next/link"
import { cx } from "@/lib/format"
import { withParams } from "./ui"

/** Page title with its buttons. */
export function Head({ title, intro, children }: { title: React.ReactNode; intro?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div><h1 className="text-[1.875rem]">{title}</h1>{intro && <p className="mt-1.5 max-w-prose">{intro}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  )
}

/** Tabs and a search box. Both live in the address, so a view can be bookmarked or sent to a colleague. */
export function Filters({ base, params, name = "status", tabs = [], search, children }: {
  base: string; params: Record<string, string | undefined>; name?: string; tabs?: { value: string; label: string; count?: number }[]; search?: string; children?: React.ReactNode
}) {
  const now = params[name] ?? ""
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line">
      <nav aria-label="Filter" className="flex max-w-full overflow-x-auto">
        {tabs.map((t) => (
          <Link key={t.value} href={withParams(base, params, { [name]: t.value, page: null })} aria-current={t.value === now ? "page" : undefined} className={cx("-mb-px border-b-3 px-3 py-2 whitespace-nowrap first:pl-0", t.value === now ? "border-ink font-semibold text-ink" : "border-transparent hover:text-ink hover:underline")}>
            {t.label}{t.count ? <span className="nums ml-1.5 text-muted">{t.count}</span> : null}
          </Link>
        ))}
      </nav>
      {(search || children) && (
        <form action={base} className="mb-2.5 flex flex-wrap items-center gap-2">
          {now && <input type="hidden" name={name} value={now} />}
          {children}
          {search && <><input type="search" name="q" defaultValue={params.q} placeholder={search} aria-label={search} className="input min-h-10 w-64" /><button className="btn btn-line btn-sm">Search</button></>}
        </form>
      )}
    </div>
  )
}

export type Column<T> = { label: string; num?: boolean; long?: boolean; cell: (row: T) => React.ReactNode }

/** A table that scrolls sideways on phones. With `select`, every row gets a checkbox called ids[] for use inside a form. */
export function List<T extends { id: string }>({ rows, columns, empty, select }: { rows: T[]; columns: Column<T>[]; empty: React.ReactNode; select?: (row: T) => string }) {
  if (!rows.length) return <div className="border-b border-line py-8">{empty}</div>
  return (
    <div className="overflow-x-auto">
      <table className="table list">
        <thead><tr>{select && <th className="w-8"><span className="sr-only">Select</span></th>}{columns.map((c) => <th key={c.label} className={c.num ? "num" : undefined}>{c.label || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-panel">
              {select && <td><input type="checkbox" name="ids[]" value={row.id} aria-label={`Select ${select(row)}`} className="mt-0.5" /></td>}
              {columns.map((c) => <td key={c.label} className={c.num ? "num" : c.long ? "long" : undefined}>{c.cell(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Label and value pairs, for details beside a page. */
export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  return <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5">{items.filter(([, v]) => v !== null && v !== undefined && v !== "" && v !== false).map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="text-ink">{v}</dd></div>)}</dl>
}

export const Panel = ({ title, children, className }: { title?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section className={cx("border border-line p-5", className)}>{title && <h2 className="mb-3 text-xl">{title}</h2>}{children}</section>
)
