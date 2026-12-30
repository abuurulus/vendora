import type { Settings } from "../settings"

type Config = Settings["bkash"]
const base = (c: Config) => `https://tokenized.${c.live ? "pay" : "sandbox"}.bka.sh/v1.2.0-beta/tokenized/checkout`

async function call(url: string, headers: Record<string, string>, body: unknown): Promise<Record<string, string>> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) })
  return res.json()
}

// bKash limits how often a token may be requested, so each one is kept for most of its hour.
let cached: { key: string; token: string; until: number } | null = null
async function authorize(c: Config) {
  const key = `${c.live}:${c.appKey}:${c.username}`
  if (cached?.key !== key || cached.until < Date.now()) {
    const data = await call(`${base(c)}/token/grant`, { username: c.username, password: c.password }, { app_key: c.appKey, app_secret: c.appSecret })
    if (!data.id_token) throw new Error(data.statusMessage || "bKash did not accept the shop credentials")
    cached = { key, token: data.id_token, until: Date.now() + 50 * 60_000 }
  }
  return { Authorization: cached.token, "X-APP-Key": c.appKey }
}

export async function createBkash(c: Config, p: { invoice: string; amount: string; payer: string; callbackUrl: string }) {
  const data = await call(`${base(c)}/create`, await authorize(c), {
    mode: "0011", payerReference: p.payer, callbackURL: p.callbackUrl, amount: p.amount, currency: "BDT", intent: "sale", merchantInvoiceNumber: p.invoice,
  })
  if (!data.paymentID || !data.bkashURL) throw new Error(data.statusMessage || "bKash could not start the payment")
  return { ref: data.paymentID, url: data.bkashURL }
}

/** Takes the money. If the reply is lost, asks bKash what happened instead of guessing. */
export async function executeBkash(c: Config, paymentID: string) {
  const auth = await authorize(c)
  let data = await call(`${base(c)}/execute`, auth, { paymentID }).catch(() => ({}) as Record<string, string>)
  if (data.transactionStatus !== "Completed") data = await call(`${base(c)}/payment/status`, auth, { paymentID })
  return { completed: data.transactionStatus === "Completed", txnId: data.trxID, amount: data.amount, invoice: data.merchantInvoiceNumber ?? data.merchantInvoice, message: data.statusMessage }
}
