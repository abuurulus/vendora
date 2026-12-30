"use server"

import { z } from "zod"
import { zDateOptional, zFlag, zOptional, zText } from "@/lib/fields"
import { plural, toMinor } from "@/lib/format"
import { action, audit } from "@/server/action"
import { sendCampaign, testCampaign } from "@/server/campaigns"
import { db } from "@/server/db"
import { UserError } from "@/server/errors"
import { adjustStock, changePrices, importProducts, productInput, saveProduct, stockInput } from "@/server/products"

const id = z.string().min(1)
const staff = (user: { name: string }) => ({ name: user.name, sellerId: null })

export const saveProductAction = action("catalog", productInput, async (input, user) => {
  const p = await saveProduct(input, staff(user))
  await audit(user, input.id ? "changed" : "added", "product", p.id, input.name)
  return { goTo: `/admin/products/${p.id}` }
})

export const deleteProduct = action("catalog", z.object({ id }), async ({ id }, user) => {
  if (await db.orderItem.count({ where: { productId: id } })) throw new UserError("This product has been sold, so it stays in your records. Archive it instead.")
  const p = await db.product.delete({ where: { id } })
  await audit(user, "deleted", "product", id, p.name)
})

export const bulkProducts = action("catalog", z.object({ ids: z.array(z.string()).max(200).default([]), job: z.enum(["ACTIVE", "DRAFT", "ARCHIVED", "PRICE"]), change: zOptional(10) }), async ({ ids, job, change }, user) => {
  if (!ids.length) throw new UserError("Tick the products first.")
  let done = `${plural(ids.length, "product")} changed`
  if (job === "PRICE") {
    const percent = /^[+-]?\d{1,3}(\.\d{1,2})?$/.test(change) ? Number(change) : NaN
    if (!percent || percent < -90 || percent > 300) throw new UserError("Enter the change in percent, for example 5 or -10.", { change: "For example 5 or -10" })
    done = `${plural(await changePrices(ids, Math.round(percent * 100)), "price")} changed by ${percent}%`
  } else await db.product.updateMany({ where: { id: { in: ids } }, data: { status: job } })
  await audit(user, "changed", "products", null, `${done}${job === "PRICE" ? "" : `: ${job.toLowerCase()}`}`)
  return { message: `${done}.` }
})

export const adjustStockAction = action("catalog", stockInput, async (input, user) => {
  const result = await adjustStock(input, staff(user))
  await audit(user, "changed", "stock", input.productId, `${result.message} ${input.note}`)
  return result
})

export const importProductsAction = action("catalog", z.object({ file: z.instanceof(File, { message: "Choose a CSV file." }) }), async ({ file }, user) => {
  if (!file.size) throw new UserError("Choose a CSV file.", { file: "Choose a file" })
  if (file.size > 4 * 1024 * 1024) throw new UserError("Keep the file under 4 MB.", { file: "Too large" })
  const result = await importProducts(await file.text(), staff(user))
  await audit(user, "imported", "products", null, `${file.name}: ${result.created} added, ${result.updated} updated, ${result.problems.length} left out`)
  return result
})

// ── Offers ───────────────────────────────────────────────────────────

export const saveOffer = action(
  "marketing",
  z.object({ id: z.string().nullish(), title: zText("a name", 80), startsAt: zDateOptional, endsAt: zDateOptional, isActive: zFlag, items: z.array(z.object({ productId: id, price: z.string() })).min(1, "Add at least one product.").max(200) }),
  async ({ id, items, startsAt, endsAt, ...data }, user) => {
    if (!startsAt || !endsAt || endsAt <= startsAt) throw new UserError("Choose when the offer starts and ends.", { endsAt: "Must be after the start" })
    const products = await db.product.findMany({ where: { id: { in: items.map((i) => i.productId) } }, select: { id: true, name: true, price: true, variants: { select: { price: true } } } })
    const rows = items.map((i) => {
      const p = products.find((p) => p.id === i.productId)
      if (!p) throw new UserError("One of the products no longer exists. Remove it from the offer.")
      if (p.variants.some((v) => v.price != null)) throw new UserError(`The options of ${p.name} have their own prices. Lower those on the product page instead.`)
      const price = toMinor(i.price)
      if (!price || price >= p.price) throw new UserError(`The offer price of ${p.name} must be lower than its normal price.`)
      return { productId: p.id, price }
    })
    const offer = await db.$transaction(async (tx) => {
      const deal = id ? await tx.deal.update({ where: { id }, data: { ...data, startsAt, endsAt } }) : await tx.deal.create({ data: { ...data, startsAt, endsAt } })
      await tx.dealItem.deleteMany({ where: { dealId: deal.id } })
      await tx.dealItem.createMany({ data: rows.map((r) => ({ ...r, dealId: deal.id })) })
      return deal
    })
    await audit(user, id ? "changed" : "added", "offer", offer.id, offer.title)
  },
)

export const deleteOffer = action("marketing", z.object({ id }), async ({ id }, user) => {
  const deal = await db.deal.delete({ where: { id } })
  await audit(user, "deleted", "offer", id, deal.title)
})

// ── Email and SMS ────────────────────────────────────────────────────

export const saveCampaign = action("marketing", z.object({ id: z.string().nullish(), channel: z.enum(["EMAIL", "SMS"]), audience: z.enum(["SUBSCRIBERS", "CUSTOMERS", "REPEAT", "LAPSED"]), subject: zOptional(120), body: zText("a message", 5000) }), async ({ id, ...data }, user) => {
  if (data.channel === "EMAIL" && !data.subject) throw new UserError("Enter a subject.", { subject: "Enter a subject" })
  if (data.channel === "SMS" && data.audience === "SUBSCRIBERS") throw new UserError("The footer list has only email addresses. Choose another group for SMS.", { audience: "Not possible for SMS" })
  if (id) {
    const saved = await db.campaign.updateMany({ where: { id, status: "DRAFT" }, data })
    if (!saved.count) throw new UserError("This one has already been sent, so it cannot be changed.")
    return { goTo: `/admin/campaigns/${id}` }
  }
  const made = await db.campaign.create({ data })
  await audit(user, "added", "campaign", made.id, data.subject || data.body.slice(0, 60))
  return { goTo: `/admin/campaigns/${made.id}` }
})
export const testCampaignAction = action("marketing", z.object({ id, to: zText("where to send it", 120) }), ({ id, to }) => testCampaign(id, to.includes("@") ? to.toLowerCase() : to.replace(/\D/g, "").replace(/^0/, "880")))
export const sendCampaignAction = action("marketing", z.object({ id }), async ({ id }, user) => {
  const n = await sendCampaign(id)
  await audit(user, "sent", "campaign", id, `To ${plural(n, "person", "people")}`)
})
export const deleteCampaign = action("marketing", z.object({ id }), async ({ id }) => {
  await db.campaign.deleteMany({ where: { id, status: "DRAFT" } })
})
