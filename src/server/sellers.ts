import { money } from "@/lib/format"
import type { SessionUser } from "./auth"
import { audit } from "./action"
import { db, type Tx } from "./db"
import { env } from "./env"
import { UserError } from "./errors"
import { publish } from "./events"
import { later, notify } from "./notify"

/** What a seller has earned, what is already on its way to them, and what they can still ask for. */
export async function sellerBalance(sellerId: string, client: Tx = db) {
  const [earned, waiting] = await Promise.all([client.sellerEntry.aggregate({ where: { sellerId }, _sum: { amount: true } }), client.payout.aggregate({ where: { sellerId, status: "REQUESTED" }, _sum: { amount: true } })])
  const balance = earned._sum.amount ?? 0
  const requested = waiting._sum.amount ?? 0
  return { balance, requested, available: balance - requested }
}

export async function requestPayout(sellerId: string, amount: number, minPayout: number): Promise<void> {
  const name = await db.$transaction(async (tx) => {
    const seller = await tx.seller.findUniqueOrThrow({ where: { id: sellerId } })
    if (!seller.payoutAccount) throw new UserError("Add your payout account under Shop details first.")
    const { available } = await sellerBalance(sellerId, tx)
    if (amount < minPayout) throw new UserError(`The smallest payout is ${money(minPayout)}.`, { amount: `At least ${money(minPayout)}` })
    if (amount > available) throw new UserError(`You can ask for up to ${money(Math.max(0, available))}.`, { amount: "More than your balance" })
    await tx.payout.create({ data: { sellerId, amount, method: seller.payoutMethod, account: seller.payoutAccount } })
    return seller.name
  })
  publish("staff", { type: "payment", title: `${name} asked for ${money(amount)}`, href: "/admin/payouts" })
}

export async function settlePayout(id: string, paid: boolean, reference: string, staff: SessionUser): Promise<void> {
  const payout = await db.$transaction(async (tx) => {
    const claimed = await tx.payout.updateMany({ where: { id, status: "REQUESTED" }, data: { status: paid ? "PAID" : "REJECTED", reference: reference || null, settledAt: new Date() } })
    if (!claimed.count) throw new UserError("This payout has already been dealt with.")
    const row = await tx.payout.findUniqueOrThrow({ where: { id }, include: { seller: true } })
    const { balance } = await sellerBalance(row.sellerId, tx)
    // A customer may have returned something since the seller asked.
    if (paid && row.amount > balance) throw new UserError(`${row.seller.name} now has only ${money(Math.max(0, balance))}. Decline this payout, so that they can ask for the right amount.`)
    if (paid) await tx.sellerEntry.create({ data: { sellerId: row.sellerId, type: "PAYOUT", amount: -row.amount, note: reference || null } })
    return row
  })
  await audit(staff, paid ? "paid" : "declined", "payout", id, `${payout.seller.name}, ${money(payout.amount)}`)
  publish(`seller:${payout.sellerId}`, { type: "seller", title: paid ? `${money(payout.amount)} is on its way to you` : "A payout was declined", href: "/seller/balance" })
}

export async function setSellerStatus(id: string, status: "ACTIVE" | "REJECTED" | "SUSPENDED", staff: SessionUser): Promise<void> {
  const seller = await db.$transaction(async (tx) => {
    const row = await tx.seller.update({ where: { id }, data: { status, ...(status === "ACTIVE" ? { approvedAt: new Date() } : {}) }, include: { user: true } })
    // Staff who also sell keep their staff role.
    if (["CUSTOMER", "SELLER"].includes(row.user.role)) await tx.user.update({ where: { id: row.userId }, data: { role: status === "ACTIVE" ? "SELLER" : "CUSTOMER" } })
    return row
  })
  await audit(staff, status === "ACTIVE" ? "approved" : status.toLowerCase(), "seller", id, seller.name)
  if (status === "ACTIVE") later(() => notify({ email: seller.email ?? seller.user.email, phone: seller.phone }, "sellerApproved", { name: seller.user.name, code: "", status: "", link: `${env.appUrl}/seller` }))
}
