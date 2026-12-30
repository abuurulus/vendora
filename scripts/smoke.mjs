// Checks a running shop from the outside, without changing anything in it:
//   npm run smoke                              http://localhost:3000
//   npm run smoke -- https://shop.example.com
const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/+$/, "")
let failed = 0
const check = async (name, run) => {
  try {
    const problem = await run()
    if (problem) failed++
    console.log(problem ? `FAIL  ${name}: ${problem}` : `ok    ${name}`)
  } catch (e) { failed++; console.log(`FAIL  ${name}: ${e.message}`) }
}
const get = (path, init) => fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(30000), ...init })
const expect = (condition, problem) => (condition ? null : problem)

let product = ""
await check("the app and its database answer", async () => expect((await (await get("/api/health")).json()).ok, "not healthy"))
await check("the home page is complete without JavaScript", async () => {
  const html = await (await get("/")).text()
  product = html.match(/href="(\/product\/[^"?]+)"/)?.[1] ?? ""
  return expect(product && /<h1/.test(html), "no product links or no heading in the HTML")
})
await check("a product page has a price search engines can read", async () => {
  const html = await (await get(product)).text()
  return expect(html.includes("application/ld+json") && html.includes("priceCurrency"), "no product data")
})
await check("search suggests products", async () => { const r = await get("/api/search?q=a"); return expect(r.status === 200, `status ${r.status}`) })
await check("unknown addresses are real 404s", async () => { const r = await get("/this-page-does-not-exist"); return expect(r.status === 404, `status ${r.status}`) })
await check("the sitemap lists products", async () => expect((await (await get("/sitemap.xml")).text()).includes("/product/"), "no products in it"))
await check("security headers are set", async () => {
  const { headers } = await get("/")
  const missing = ["content-security-policy", "x-content-type-options", "referrer-policy"].filter((h) => !headers.has(h))
  return expect(!missing.length, `missing ${missing.join(", ")}`)
})
for (const path of ["/admin", "/admin/orders", "/admin/settings", "/seller", "/rider", "/account"]) {
  await check(`${path} needs a sign-in`, async () => { const r = await get(path); return expect([302, 303, 307].includes(r.status) && /login/.test(r.headers.get("location") ?? ""), `status ${r.status}`) })
}
for (const path of ["/api/export/customers", "/api/export/orders", "/api/live/staff"]) {
  await check(`${path} is closed to strangers`, async () => { const r = await get(path); return expect([401, 403, 404].includes(r.status), `status ${r.status}`) })
}
await check("strangers cannot upload files", async () => { const r = await get("/api/upload", { method: "POST", headers: { origin: base }, body: new FormData() }); return expect([401, 403, 404].includes(r.status), `status ${r.status}`) })
await check("made-up payment callbacks change nothing and do not crash", async () => {
  const a = await get("/api/payments/bkash?paymentID=made-up&status=success")
  const b = await get("/api/payments/sslcommerz?ipn=1", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "tran_id=made-up&val_id=1&status=VALID&amount=1" })
  return expect(a.status < 500 && b.status < 500, `status ${a.status} and ${b.status}`)
})
if (base.startsWith("https://")) await check("test payments are off", async () => { const r = await get("/pay/test/x"); return expect(r.status === 404, `status ${r.status}`) })

console.log(failed ? `\n${failed} problems` : "\nEverything looks fine")
process.exitCode = failed ? 1 : 0
