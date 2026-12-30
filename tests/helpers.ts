import type { Permission } from "@/lib/constants"
import { db } from "@/server/db"
import { saveSettings } from "@/server/settings"
import type { SessionUser } from "@/server/auth"

let n = 0
export const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++n}`

export async function makeProduct(over: { price?: number; stock?: number; sellerId?: string; variants?: number[] } = {}) {
  const category = await db.category.upsert({ where: { slug: "test" }, create: { name: "Test", slug: "test" }, update: {} })
  const key = unique("product")
  return db.product.create({
    data: {
      name: key, slug: key, sku: key, status: "ACTIVE", price: over.price ?? 10000, stock: over.variants?.reduce((a, b) => a + b, 0) ?? over.stock ?? 10,
      sellerId: over.sellerId, categoryId: category.id,
      variants: over.variants && { create: over.variants.map((stock, i) => ({ name: `Option ${i}`, sku: `${key}-${i}`, stock })) },
    },
    include: { variants: true },
  })
}

export async function makeUser(role = "CUSTOMER", walletBalance = 0, permissions: Permission[] = []): Promise<SessionUser> {
  const user = await db.user.create({ data: { name: unique("user"), email: `${unique("u")}@example.test`, role, walletBalance } })
  return { id: user.id, name: user.name, email: user.email, phone: null, role: user.role as SessionUser["role"], permissions, seller: null, walletBalance }
}

export async function makeSeller(commissionBps = 1000) {
  const user = await makeUser("SELLER")
  return db.seller.create({ data: { userId: user.id, name: unique("Shop"), slug: unique("shop"), status: "ACTIVE", phone: "8801700000000", address: "Road 1", district: "Dhaka", commissionBps } })
}

export async function makeCart(items: { productId: string; variantId?: string; qty: number }[], couponCode?: string) {
  return (await db.cart.create({ data: { tokenHash: unique("cart"), couponCode, items: { create: items } } })).id
}

export async function shopDefaults() {
  await db.shippingZone.deleteMany()
  await db.shippingZone.create({ data: { name: "Dhaka", districts: "Dhaka", fee: 7000 } })
  await saveSettings("checkout", { codEnabled: true, guestCheckout: true, walletEnabled: true })
}

export const contact = { name: "Test Buyer", phone: "8801712345678", line1: "House 1, Road 2", area: "Mirpur", district: "Dhaka" }
export const stockOf = async (id: string) => (await db.product.findUniqueOrThrow({ where: { id } })).stock
