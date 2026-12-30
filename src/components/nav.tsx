"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cx } from "@/lib/format"

export type NavLink = { href: string; label: string; count?: number }

/** Side navigation. On small screens it becomes a menu that closes after a choice. */
export function NavLinks({ links, label, exact = [] }: { links: (NavLink | { heading: string })[]; label: string; exact?: string[] }) {
  const path = usePathname()
  const isOn = (href: string) => (exact.includes(href) ? path === href : path === href || path.startsWith(`${href}/`))
  const here = links.find((l): l is NavLink => "href" in l && isOn(l.href))
  const list = (
    <ul>
      {links.map((l) => "heading" in l
        ? <li key={l.heading} className="cond mt-5 mb-1 px-3 font-bold first:mt-0">{l.heading}</li>
        : (
          <li key={l.href}>
            <Link href={l.href} aria-current={isOn(l.href) ? "page" : undefined} className={cx("flex items-center justify-between gap-3 border-l-4 px-3 py-1.5", isOn(l.href) ? "border-brand bg-white font-semibold text-ink lg:bg-panel" : "border-transparent hover:border-line hover:text-ink")}>
              {l.label}{l.count ? <span className="nums bg-ink px-1.5 text-sm font-semibold text-white">{l.count}</span> : null}
            </Link>
          </li>
        ))}
    </ul>
  )
  return (
    <nav aria-label={label}>
      <details key={path} className="border border-line bg-white lg:hidden"><summary className="px-4 py-2.5 font-semibold text-ink">{here?.label ?? "Menu"}</summary><div className="border-t border-line py-2">{list}</div></details>
      <div className="hidden lg:block">{list}</div>
    </nav>
  )
}
