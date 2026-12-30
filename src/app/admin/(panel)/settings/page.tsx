import Link from "next/link"
import { Head } from "@/components/admin"
import { can, requireStaff } from "@/server/auth"
import { SETTING_PAGES } from "@/server/setting-fields"
import { getSettings, isService, type SettingsKey } from "@/server/settings"

export const metadata = { title: "Settings" }
export default async function Settings() {
  const owner = can(await requireStaff("settings"), "admin")
  const s = await getSettings()
  const groups = Map.groupBy((Object.entries(SETTING_PAGES) as [SettingsKey, (typeof SETTING_PAGES)[SettingsKey]][]).filter(([key]) => owner || !isService(key)), ([, p]) => p.group)
  const more = [["/admin/zones", "Delivery prices", "Zones, prices, delivery times and where cash on delivery is allowed."], ["/admin/pickup-points", "Pickup points", "Places where customers can collect."], ...(owner ? [["/admin/staff", "Staff", "Who can sign in here."], ["/admin/roles", "Staff roles", "What each colleague may open."]] : [])]
  return (
    <>
      <Head title="Settings" intro={`Changes work straight away. Nothing needs a restart.${owner ? "" : " Only an owner can change staff and the payment and message services."}`} />
      <div className="grid max-w-5xl gap-10 md:grid-cols-2">
        {[...groups].map(([group, pages]) => (
          <section key={group}><h2 className="mb-2 text-xl">{group}</h2>
            <ul className="divide-y divide-line border-y border-line">
              {pages.map(([key, p]) => { const on = "enabled" in s[key] ? (s[key] as { enabled: boolean }).enabled : null; return <li key={key} className="py-2.5"><p className="flex justify-between gap-4"><Link href={`/admin/settings/${key}`} className="link font-semibold">{p.title}</Link>{on !== null && <span className={on ? "font-semibold text-good" : "text-muted"}>{on ? "On" : "Off"}</span>}</p><p className="text-[0.9375rem]">{p.intro}</p></li> })}
            </ul>
          </section>
        ))}
        <section><h2 className="mb-2 text-xl">{owner ? "Delivery and people" : "Delivery"}</h2><ul className="divide-y divide-line border-y border-line">{more.map(([href, label, text]) => <li key={href} className="py-2.5"><Link href={href} className="link font-semibold">{label}</Link><p className="text-[0.9375rem]">{text}</p></li>)}</ul></section>
      </div>
    </>
  )
}
