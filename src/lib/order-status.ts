import { STAGES, type ShipmentStatus } from "./constants"

const NEXT: Record<ShipmentStatus, ShipmentStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PACKED", "SHIPPED", "CANCELLED"],
  PACKED: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED", "RETURNED"],
  DELIVERED: [],
  CANCELLED: [],
  RETURNED: [],
}
/** Finished parcels keep their amount, so always ask toCollect() what a courier has to bring back. */
export const isUnderWay = (status: string): boolean => ["PENDING", "CONFIRMED", "PACKED", "SHIPPED"].includes(status)

/** Cash to bring back for a parcel. The method stops being COD as soon as the money arrives another way. */
export const toCollect = (order: { paymentMethod: string }, parcel: { status: string; amount: number }): number =>
  order.paymentMethod === "COD" && isUnderWay(parcel.status) ? parcel.amount : 0

/** Whether parcels that are still under way have been paid. With cash on delivery they never are. */
export const isPrepaid = (o: { paymentMethod: string; paymentStatus: string }): boolean =>
  o.paymentMethod !== "COD" && ["PAID", "PARTLY_REFUNDED"].includes(o.paymentStatus)

export const nextStatuses = (from: string): ShipmentStatus[] => NEXT[from as ShipmentStatus] ?? []

/** An order is only as far along as its slowest parcel. Cancelled and returned parcels are ignored while others remain. */
export function deriveOrderStatus(parcels: string[]): ShipmentStatus {
  const active = parcels.filter((s) => s !== "CANCELLED" && s !== "RETURNED")
  if (!active.length) return parcels.includes("RETURNED") ? "RETURNED" : "CANCELLED"
  return STAGES[Math.min(...active.map((s) => STAGES.indexOf(s as (typeof STAGES)[number])))]
}
