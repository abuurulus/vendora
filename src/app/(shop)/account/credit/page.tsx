import type { Metadata } from "next"
import { CopyButton } from "@/components/shop"
import { Empty } from "@/components/ui"
import { day, money, percent } from "@/lib/format"
import { requireUser } from "@/server/auth"
import { randomToken } from "@/server/crypto"
import { db } from "@/server/db"
import { env } from "@/server/env"
import { getSettings } from "@/server/settings"

export const metadata: Metadata = { title: "Store credit" }
const REASON: Record<string, string> = { REFUND: "Refund", ORDER: "Used for an order", REFERRAL: "A friend ordered", ADJUSTMENT: "Changed by the shop" }
export default async function CreditPage() {
  const user = await requireUser("/account/credit")
  const [entries, { referral }] = await Promise.all([db.walletEntry.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100 }), getSettings()])
  let code = referral.enabled ? (await db.user.findUniqueOrThrow({ where: { id: user.id } })).referralCode : null
  if (referral.enabled && !code) code = (await db.user.update({ where: { id: user.id }, data: { referralCode: randomToken().slice(0, 8) } })).referralCode
  const link = `${env.appUrl}/register?ref=${code}`
  return (
    <>
      <h1>Store credit</h1>
      <p className="cond nums mt-3 text-[2.5rem] font-extrabold">{money(user.walletBalance)}</p>
      <p>Tick “Use my store credit first” at checkout to spend it.</p>
      {code && <div className="notice notice-warn mt-6"><h2 className="text-xl">Tell a friend</h2><p className="mt-1">When someone joins with your link, you get {percent(referral.rewardBps)} of what they spend as credit, once each order is delivered.</p><p className="mt-3 flex flex-wrap items-center gap-3"><code className="bg-panel px-2 py-1 font-sans break-all">{link}</code><CopyButton text={link}>Copy link</CopyButton></p></div>}
      <h2 className="mt-8 mb-3">History</h2>
      {entries.length ? <table className="table"><thead><tr><th scope="col">Date</th><th scope="col">What</th><th scope="col" className="num">Amount</th></tr></thead><tbody>{entries.map((e) => <tr key={e.id}><td className="nums whitespace-nowrap">{day(e.createdAt)}</td><td>{REASON[e.reason] ?? e.reason}{e.reference && ` ${e.reference}`}{e.note && <span className="block text-[0.9375rem] text-muted">{e.note}</span>}</td><td className={`num font-semibold ${e.amount > 0 ? "text-good" : "text-ink"}`}>{e.amount > 0 && "+"}{money(e.amount)}</td></tr>)}</tbody></table> : <Empty title="No credit yet"><p>Refunds arrive here straight away.</p></Empty>}
    </>
  )
}
