import Link from "next/link"
import { logoutAction } from "@/app/(shop)/account-actions"
import { ActionButton } from "./form"
import { NavLinks, type NavLink } from "./nav"
import { Live } from "./shop"

/** Frame around the admin and the seller pages: coloured bar, menu on the left, live updates. */
export function Shell({ title, home, live, links, person, finder, children }: { title: string; home: string; live: string; links: (NavLink | { heading: string })[]; person: string; finder?: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <Live url={live} announce />
      <a href="#main" className="sr-only focus:not-sr-only">Skip to content</a>
      <header className="no-print bg-brand text-on-brand">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 lg:px-6">
          <Link href={home} className="cond text-xl font-extrabold text-inherit!">{title}</Link>
          {finder}
          <p className="ml-auto flex flex-wrap items-center gap-x-5 font-semibold"><Link href="/" className="hover:underline">Open the shop</Link><span className="font-normal max-sm:hidden">{person}</span><ActionButton action={logoutAction} className="link text-inherit!">Sign out</ActionButton></p>
        </div>
      </header>
      <div className="grid items-start gap-x-8 gap-y-5 px-4 py-5 lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:px-6">
        <div className="no-print lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto"><NavLinks links={links} label={title} exact={[home]} /></div>
        <main id="main" className="max-w-[84rem] min-w-0 pb-16">{children}</main>
      </div>
    </>
  )
}
