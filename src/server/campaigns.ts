import { randomToken } from "./crypto"
import { segment, SEGMENTS } from "./customers"
import { db } from "./db"
import { env } from "./env"
import { UserError } from "./errors"
import { later, sendEmail, sendSms } from "./notify"
import { getSettings } from "./settings"

export const AUDIENCES: Record<string, string> = { SUBSCRIBERS: "Email list from the footer", CUSTOMERS: "Customers who agreed to offers", REPEAT: `${SEGMENTS.REPEAT}, and agreed to offers`, LAPSED: `${SEGMENTS.LAPSED}, and agreed to offers` }

/** Only people who said yes. Anyone who clicked "stop" is left out, whichever list they are on. */
export async function recipients(channel: string, audience: string): Promise<string[]> {
  if (channel === "SMS") {
    if (audience === "SUBSCRIBERS") return []
    return (await db.user.findMany({ where: { AND: [await segment(audience), { marketingOptIn: true, isSuspended: false, phone: { not: null } }] }, select: { phone: true } })).map((u) => u.phone!)
  }
  if (audience === "SUBSCRIBERS") return (await db.subscriber.findMany({ where: { isActive: true }, select: { email: true } })).map((s) => s.email)
  const [people, stopped] = await Promise.all([db.user.findMany({ where: { AND: [await segment(audience), { marketingOptIn: true, isSuspended: false, email: { not: null } }] }, select: { email: true } }), db.subscriber.findMany({ where: { isActive: false }, select: { email: true } })])
  const no = new Set(stopped.map((s) => s.email))
  return people.map((u) => u.email!).filter((e) => !no.has(e))
}

async function sendOne(channel: string, to: string, subject: string, body: string): Promise<boolean> {
  if (channel === "SMS") return sendSms(to, body, "campaign")
  const { token } = await db.subscriber.upsert({ where: { email: to }, create: { email: to, token: randomToken() }, update: {} })
  return sendEmail(to, subject, `${body}\n\nYou get this because you agreed to receive offers. Stop them here: ${env.appUrl}/unsubscribe?token=${token}`, "campaign")
}

export async function testCampaign(id: string, to: string): Promise<void> {
  const c = await db.campaign.findUniqueOrThrow({ where: { id } })
  const ok = c.channel === "SMS" ? await sendSms(to, c.body, "campaign") : await sendEmail(to, `[Test] ${c.subject}`, c.body, "campaign")
  if (!ok) throw new UserError(`It was not sent. Check the ${c.channel === "SMS" ? "SMS" : "email"} settings.`)
}

/**
 * Claims the campaign so a second click cannot send it twice, then sends in the background.
 * ponytail: one after another in this process. Use a queue once lists grow past a few thousand.
 */
export async function sendCampaign(id: string): Promise<number> {
  const settings = await getSettings()
  const c = await db.campaign.findUniqueOrThrow({ where: { id } })
  if (!settings[c.channel === "SMS" ? "sms" : "email"].enabled) throw new UserError(`Turn on ${c.channel === "SMS" ? "SMS" : "email"} under Settings first.`)
  const list = await recipients(c.channel, c.audience)
  if (!list.length) throw new UserError("Nobody is on this list yet.")
  const claimed = await db.campaign.updateMany({ where: { id, status: "DRAFT" }, data: { status: "SENDING", sentAt: new Date() } })
  if (!claimed.count) throw new UserError("This campaign has already been sent.")
  later(async () => {
    for (const to of list) {
      const ok = await sendOne(c.channel, to, c.subject, c.body).catch(() => false)
      await db.campaign.update({ where: { id }, data: ok ? { sentCount: { increment: 1 } } : { failCount: { increment: 1 } } })
    }
    await db.campaign.update({ where: { id }, data: { status: "SENT" } })
  })
  return list.length
}
