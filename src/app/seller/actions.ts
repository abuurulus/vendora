"use server"

import { z } from "zod"
import { DISTRICTS } from "@/lib/constants"
import { zEmailOptional, zMoney, zOptional, zPhone, zText } from "@/lib/fields"
import { action } from "@/server/action"
import type { SessionUser } from "@/server/auth"
import { db } from "@/server/db"
import { UserError } from "@/server/errors"
import { IMAGE } from "@/server/fields"
import { moveShipment } from "@/server/orders"
import { adjustStock, productInput, saveProduct, stockInput } from "@/server/products"
import { requestPayout } from "@/server/sellers"
import { getSettings } from "@/server/settings"

const mine = (user: SessionUser) => ({ name: user.seller!.name, sellerId: user.seller!.id })

/** Sellers prepare and send their own parcels. Only the shop marks them as delivered, because that is when the money is paid out. */
export const moveMyParcel = action("seller", z.object({ id: z.string(), to: z.enum(["CONFIRMED", "PACKED", "SHIPPED", "CANCELLED"]), courier: zOptional(60), trackingCode: zOptional(60), reason: zOptional(200) }), async ({ id, ...change }, user) => {
  if (!(await db.shipment.count({ where: { id, sellerId: user.seller!.id } }))) throw new UserError("We could not find that parcel.")
  if (change.to === "SHIPPED" && !change.courier) throw new UserError("Enter which courier has it.", { courier: "Enter the courier" })
  if (change.to === "CANCELLED" && !change.reason) throw new UserError("Tell the customer why.", { reason: "Enter a reason" })
  await moveShipment(id, change, { name: user.seller!.name })
})

export const saveMyProduct = action("seller", productInput, async (input, user) => {
  const { sellers } = await getSettings()
  // Cost, "show first" and the web address stay with the shop.
  const old = input.id ? await db.product.findFirst({ where: { id: input.id, sellerId: user.seller!.id }, select: { slug: true, isFeatured: true, costPrice: true } }) : null
  const p = await saveProduct({ ...input, slug: old?.slug ?? "", isFeatured: old?.isFeatured ?? false, costPrice: old?.costPrice ?? null }, { ...mine(user), review: sellers.reviewProducts })
  return { goTo: `/seller/products/${p.id}`, message: p.status === "REVIEW" ? "Saved. The shop checks it before it goes on sale." : "Saved" }
})
export const adjustMyStock = action("seller", stockInput, (input, user) => adjustStock(input, mine(user)))

export const answerMyQuestion = action("seller", z.object({ id: z.string(), answer: zText("an answer", 1500) }), async ({ id, answer }, user) => {
  const done = await db.question.updateMany({ where: { id, product: { sellerId: user.seller!.id } }, data: { answer, answeredBy: user.seller!.name, answeredAt: new Date() } })
  if (!done.count) throw new UserError("We could not find that question.")
})

export const askForPayout = action("seller", z.object({ amount: zMoney }), async ({ amount }, user) => {
  const { sellers } = await getSettings()
  await requestPayout(user.seller!.id, amount, sellers.minPayout)
})

export const saveMyShop = action(
  "seller",
  z.object({ name: zText("a shop name", 60), about: zOptional(1000), logo: zOptional(200).refine((v) => !v || IMAGE.test(v), "Upload the photo again."), phone: zPhone, email: zEmailOptional, address: zText("an address", 200), district: z.enum(DISTRICTS, "Choose a district."), payoutMethod: z.enum(["BKASH", "NAGAD", "BANK"]), payoutAccount: zText("where to send your money", 120) }),
  async ({ logo, email, ...data }, user) => { await db.seller.update({ where: { id: user.seller!.id }, data: { ...data, logo: logo || null, email: email || null } }) },
)
