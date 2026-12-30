import type { Settings } from "../settings"

type Config = Settings["sslcommerz"]
const base = (c: Config) => (c.live ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com")

export async function createSslcommerz(c: Config, p: { ref: string; amount: string; returnUrl: string; ipnUrl: string; name: string; email: string; phone: string; address: string; district: string; items: number; label: string }) {
  const res = await fetch(`${base(c)}/gwprocess/v4/api.php`, {
    method: "POST", signal: AbortSignal.timeout(20000),
    body: new URLSearchParams({
      store_id: c.storeId, store_passwd: c.storePassword, total_amount: p.amount, currency: "BDT", tran_id: p.ref,
      success_url: p.returnUrl, fail_url: p.returnUrl, cancel_url: p.returnUrl, ipn_url: p.ipnUrl,
      cus_name: p.name, cus_email: p.email, cus_phone: p.phone, cus_add1: p.address, cus_city: p.district, cus_country: "Bangladesh",
      shipping_method: "NO", num_of_item: String(p.items), product_name: p.label, product_category: "General", product_profile: "general",
    }),
  })
  const data = await res.json()
  if (!data.GatewayPageURL) throw new Error(data.failedreason || "SSLCommerz could not start the payment")
  return { ref: String(data.sessionkey ?? ""), url: String(data.GatewayPageURL) }
}

/** What the browser or the IPN claims is ignored. Only this server-to-server answer counts. */
export async function validateSslcommerz(c: Config, valId: string) {
  const query = new URLSearchParams({ val_id: valId, store_id: c.storeId, store_passwd: c.storePassword, v: "1", format: "json" })
  const data = await (await fetch(`${base(c)}/validator/api/validationserverAPI.php?${query}`, { signal: AbortSignal.timeout(20000) })).json()
  return {
    valid: data.status === "VALID" || data.status === "VALIDATED", ref: String(data.tran_id ?? ""), amount: String(data.amount ?? ""), currency: String(data.currency_type ?? data.currency ?? ""),
    txnId: String(data.bank_tran_id ?? ""), risky: String(data.risk_level) === "1", method: String(data.card_type ?? ""),
  }
}
