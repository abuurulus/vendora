import { cx } from "@/lib/format"

export type Point = { label: string; value: number; note?: string }

/** Next clean number above the largest value, so the axis reads 0, 50,000, 1,00,000. */
const top = (max: number) => {
  const unit = 10 ** Math.floor(Math.log10(max))
  return [1, 2, 4, 6, 10].map((n) => n * unit).find((n) => n >= max)!
}

/** One measure over time as columns. Plain HTML: it prints, works without JavaScript, and the table below holds every value. */
export function Columns({ points, format, title }: { points: Point[]; format: (n: number) => string; title: string }) {
  const max = top(Math.max(100_00, ...points.map((p) => p.value))) // at least ৳100, so days without sales do not get an axis in fractions of a taka
  const peak = points.reduce((best, p, i) => (p.value > points[best].value ? i : best), 0)
  const every = Math.max(1, Math.ceil(points.length / 7))
  const side = (i: number) => (i < points.length / 4 ? "left-0" : i > (points.length * 3) / 4 ? "right-0" : "left-1/2 -translate-x-1/2")
  return (
    <figure aria-label={title}>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 pt-6">
        <div className="nums flex h-48 flex-col justify-between text-right text-sm text-muted" aria-hidden>{[max, max / 2, 0].map((n) => <span key={n} className="-my-2.5">{format(n)}</span>)}</div>
        <div className="relative h-48">
          {[0, 50, 100].map((y) => <div key={y} className={cx("absolute inset-x-0 border-t", y === 100 ? "border-edge" : "border-line")} style={{ top: `${y}%` }} />)}
          <ol className="absolute inset-0 flex">
            {points.map((p, i) => (
              <li key={p.label} tabIndex={0} aria-label={`${p.label}: ${format(p.value)}`} className="group relative flex h-full flex-1 items-end justify-center px-px outline-offset-0 hover:bg-panel">
                {i === peak && p.value > 0 && <span className={cx("nums absolute text-sm font-semibold whitespace-nowrap text-ink group-hover:hidden", side(i))} style={{ bottom: `calc(${(p.value / max) * 100}% + 3px)` }}>{format(p.value)}</span>}
                <span className="block w-full max-w-6 rounded-t-[4px] bg-link" style={{ height: `${(p.value / max) * 100}%` }} />
                <span className={cx("pointer-events-none absolute bottom-full z-10 hidden bg-ink px-2.5 py-1.5 text-sm whitespace-nowrap text-white group-hover:block group-focus:block", side(i))}><strong>{format(p.value)}</strong><br />{p.label}{p.note && <><br />{p.note}</>}</span>
              </li>
            ))}
          </ol>
        </div>
        <span />
        <ol className="flex pt-1.5 text-sm text-muted" aria-hidden>{points.map((p, i) => <li key={p.label} className="relative h-5 flex-1">{i % every === 0 && i <= points.length - every / 2 && <span className={cx("absolute whitespace-nowrap", i === 0 ? "left-0" : "left-1/2 -translate-x-1/2")}>{p.label}</span>}</li>)}</ol>
      </div>
      <details className="mt-3"><summary className="link w-fit">Show the numbers</summary>
        <table className="table mt-2 max-w-md"><thead><tr><th>Day</th><th className="num">{title}</th><th /></tr></thead><tbody>{points.map((p) => <tr key={p.label}><td>{p.label}</td><td className="num">{format(p.value)}</td><td>{p.note}</td></tr>)}</tbody></table>
      </details>
    </figure>
  )
}

/** Length of one value next to its number in a table. */
export const Bar = ({ value, max }: { value: number; max: number }) => <span aria-hidden className="mt-1.5 block h-2.5 rounded-r-[4px] bg-link" style={{ width: `${max > 0 ? Math.max(0, (value / max) * 100) : 0}%`, minWidth: value > 0 ? 2 : 0 }} />
