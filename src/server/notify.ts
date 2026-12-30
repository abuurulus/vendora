import { after } from "next/server"
import nodemailer from "nodemailer"
import { db } from "./db"
import { getSettings, type Settings } from "./settings"

type Vars = Record<string, string>
type Template = {
  subject: (v: Vars, shop: string) => string
  body: (v: Vars, shop: string) => string
  button?: string
  sms?: (v: Vars, shop: string) => string
  /** Which approved WhatsApp template to use, and the values for {{1}}, {{2}}… */
  whatsapp?: { template: "orderTemplate" | "statusTemplate"; values: (v: Vars) => string[] }
}

const TEMPLATES = {
  orderPlaced: {
    subject: (v) => `We have your order ${v.code}`,
    body: (v) => `Hello ${v.name},\n\nThank you for your order. The amount to pay is ${v.total}.\n\nWe will message you when it ships.`,
    button: "See your order",
    sms: (v, shop) => `${shop}: we have your order ${v.code}, ${v.total}. Track it: ${v.link}`,
    whatsapp: { template: "orderTemplate", values: (v) => [v.name, v.code, v.total] },
  },
  paymentReceived: {
    subject: (v) => `Payment received for ${v.code}`,
    body: (v) => `Hello ${v.name},\n\nWe received your payment of ${v.total} for order ${v.code}. We are getting it ready.`,
    button: "See your order",
  },
  orderStatus: {
    subject: (v) => `Order ${v.code}: ${v.status}`,
    body: (v) => `Hello ${v.name},\n\nYour order ${v.code} is now ${v.status}.`,
    button: "Track your order",
    sms: (v, shop) => `${shop}: order ${v.code} is now ${v.status}. ${v.link}`,
    whatsapp: { template: "statusTemplate", values: (v) => [v.name, v.code, v.status] },
  },
  returnUpdate: {
    subject: (v) => `Your return for ${v.code} was ${v.status}`,
    body: (v) => `Hello ${v.name},\n\nYour return request for order ${v.code} was ${v.status}. Open the order to see the details.`,
    button: "See your order",
  },
  code: {
    subject: (v, shop) => `${v.code} is your ${shop} code`,
    body: (v) => `Your code is ${v.code}.\n\nIt works for 10 minutes. If you did not ask for it, you can ignore this message. Never share it with anyone, including our staff.`,
    sms: (v, shop) => `${v.code} is your ${shop} code. It works for 10 minutes. Do not share it.`,
  },
  reply: {
    subject: (v) => `Re: ${v.subject}`,
    body: (v) => `Hello ${v.name},\n\n${v.message}`,
  },
  sellerApproved: {
    subject: (_, shop) => `Your ${shop} shop is open`,
    body: (v) => `Hello ${v.name},\n\nYour application was approved. You can add products and receive orders now.`,
    button: "Open your seller page",
    sms: (v, shop) => `${shop}: your shop was approved. Start here: ${v.link}`,
  },
} satisfies Record<string, Template>
export type TemplateName = keyof typeof TEMPLATES

/** Runs after the response has been sent, so a slow mail server never slows down checkout. */
export function later(task: () => Promise<unknown>): void {
  const run = () => task().catch((error) => console.error("[notify]", error))
  try {
    after(run)
  } catch {
    void run() // outside a request, for example in the maintenance timer
  }
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function emailHtml(shop: Settings["shop"], body: string, button?: { label: string; href: string }): string {
  const paragraphs = body.split("\n\n").map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("")
  const action = button ? `<p style="margin:24px 0"><a href="${escapeHtml(button.href)}" style="background:#000;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold;border-radius:4px;display:inline-block">${escapeHtml(button.label)}</a></p>` : ""
  const contact = [shop.supportPhone, shop.supportEmail].filter(Boolean).map(escapeHtml).join(" &nbsp; ")
  return `<!doctype html><html><body style="margin:0;background:#f3f4f4;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#2b2b2b"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fff"><tr><td style="background:${shop.brandColor};padding:16px 24px;font-weight:bold;font-size:20px;color:#000">${escapeHtml(shop.name)}</td></tr><tr><td style="padding:24px">${paragraphs}${action}</td></tr><tr><td style="padding:16px 24px;border-top:1px solid #dcdedf;font-size:13px;color:#666">${contact || escapeHtml(shop.name)}</td></tr></table></td></tr></table></body></html>`
}

async function record(channel: string, recipient: string, template: string, body: string, provider: string, send: () => Promise<string | undefined>): Promise<boolean> {
  // One-time codes are never written to the log.
  const safeBody = template === "code" ? "(one-time code)" : body.slice(0, 1000)
  try {
    const providerRef = await send()
    await db.messageLog.create({ data: { channel, recipient, template, body: safeBody, provider, providerRef, status: "SENT" } })
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await db.messageLog.create({ data: { channel, recipient, template, body: safeBody, provider, status: "FAILED", error: message.slice(0, 500) } })
    return false
  }
}

export async function sendEmail(to: string, subject: string, body: string, template: string, button?: { label: string; href: string }): Promise<boolean> {
  const { email, shop } = await getSettings()
  if (!email.enabled || !email.host) return false
  return record("EMAIL", to, template, `${subject}\n\n${body}`, email.host, async () => {
    const transport = nodemailer.createTransport({
      host: email.host, port: email.port, secure: email.port === 465, requireTLS: email.port === 587,
      auth: email.user ? { user: email.user, pass: email.password } : undefined, connectionTimeout: 10000, socketTimeout: 15000,
    })
    const info = await transport.sendMail({ from: email.from || email.user, to, subject, text: button ? `${body}\n\n${button.label}: ${button.href}` : body, html: emailHtml(shop, body, button) })
    return info.messageId
  })
}

const form = (url: string, data: Record<string, string>, headers: Record<string, string> = {}) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(data), signal: AbortSignal.timeout(10000) })

export async function sendSms(phone: string, body: string, template: string): Promise<boolean> {
  const { sms } = await getSettings()
  if (!sms.enabled) return false
  return record("SMS", phone, template, body, sms.provider, async () => {
    if (sms.provider === "bulksmsbd") {
      const data = await (await form("https://bulksmsbd.net/api/smsapi", { api_key: sms.apiKey, senderid: sms.senderId, number: phone, message: body })).json()
      if (Number(data.response_code) !== 202) throw new Error(data.error_message || `BulkSMSBD code ${data.response_code}`)
      return data.message_id ? String(data.message_id) : undefined
    }
    if (sms.provider === "alpha") {
      const data = await (await form("https://api.sms.net.bd/sendsms", { api_key: sms.apiKey, msg: body, to: phone, ...(sms.senderId ? { sender_id: sms.senderId } : {}) })).json()
      if (Number(data.error) !== 0) throw new Error(data.msg || `Alpha SMS error ${data.error}`)
      return data.data?.request_id ? String(data.data.request_id) : undefined
    }
    const basic = Buffer.from(`${sms.accountSid}:${sms.authToken}`).toString("base64")
    const res = await form(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sms.accountSid)}/Messages.json`, { To: `+${phone}`, From: sms.senderId, Body: body }, { Authorization: `Basic ${basic}` })
    const data = await res.json()
    if (!res.ok) throw new Error(data.message || `Twilio HTTP ${res.status}`)
    return data.sid
  })
}

/** The request Meta's Cloud API expects for an approved template. */
export const whatsappPayload = (to: string, template: string, language: string, values: string[]) => ({
  messaging_product: "whatsapp", to, type: "template",
  template: { name: template, language: { code: language }, components: [{ type: "body", parameters: values.map((text) => ({ type: "text", text })) }] },
})

export async function sendWhatsapp(phone: string, templateName: string, values: string[], label: string): Promise<boolean> {
  const { whatsapp: w } = await getSettings()
  if (!w.enabled || !w.phoneNumberId || !w.accessToken) return false
  return record("WHATSAPP", phone, label, `${templateName}: ${values.join(", ")}`, "meta", async () => {
    const res = await fetch(`https://graph.facebook.com/${w.apiVersion}/${w.phoneNumberId}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${w.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(whatsappPayload(phone, templateName, w.language, values)), signal: AbortSignal.timeout(10000),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error?.message || `WhatsApp HTTP ${res.status}`)
    return data.messages?.[0]?.id
  })
}

/** Sends one message through every channel that is switched on. Returns whether any of them worked. */
export async function notify(to: { email?: string | null; phone?: string | null }, name: TemplateName, vars: Vars): Promise<boolean> {
  const { shop, whatsapp } = await getSettings()
  const t: Template = TEMPLATES[name]
  const jobs: Promise<boolean>[] = []
  if (to.email) jobs.push(sendEmail(to.email, t.subject(vars, shop.name), t.body(vars, shop.name), name, t.button && vars.link ? { label: t.button, href: vars.link } : undefined))
  if (to.phone && t.sms) jobs.push(sendSms(to.phone, t.sms(vars, shop.name), name))
  if (to.phone && t.whatsapp) jobs.push(sendWhatsapp(to.phone, whatsapp[t.whatsapp.template], t.whatsapp.values(vars), name))
  return (await Promise.all(jobs)).some(Boolean)
}
