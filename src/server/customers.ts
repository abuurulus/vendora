import type { Prisma } from "@prisma/client"
import { db } from "./db"

const LAPSED_DAYS = 90
/** Groups of customers, used for the customer list and for campaigns. */
export const SEGMENTS: Record<string, string> = { REPEAT: "Bought more than once", LAPSED: `Not back for ${LAPSED_DAYS} days`, NEVER: "Never ordered" }

export async function segment(kind: string | undefined): Promise<Prisma.UserWhereInput> {
  const ids = async (having: Prisma.OrderScalarWhereWithAggregatesInput) =>
    (await db.order.groupBy({ by: ["userId"], where: { userId: { not: null }, status: { notIn: ["CANCELLED", "RETURNED"] } }, having })).map((g) => g.userId!)
  if (kind === "REPEAT") return { id: { in: await ids({ userId: { _count: { gt: 1 } } }) } }
  if (kind === "LAPSED") return { id: { in: await ids({ createdAt: { _max: { lt: new Date(Date.now() - LAPSED_DAYS * 86400000) } } }) } }
  if (kind === "NEVER") return { orders: { none: {} } }
  return {}
}

export const splitTags = (text: string) => [...new Set(text.split(",").map((t) => t.trim()).filter(Boolean))].slice(0, 10)
