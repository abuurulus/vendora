/**
 * Demo data: npm run setup -- --demo   (or npm run db:seed on an empty database)
 *
 * All people here are made up. Every demo account uses DEMO_PASSWORD below:
 *   owner@vendora.test   everything          staff@vendora.test   orders and support only
 *   seller@vendora.test  a seller's portal   rider@vendora.test   the delivery portal
 *   buyer@vendora.test   a customer
 */
import type { Prisma } from "@prisma/client"
import { addDays, DAY } from "./time"
import { categories, products } from "./demo-products"
import { posts, pages } from "./demo-content"
import { slugify } from "../src/lib/format"
import { settleOptionPrices } from "../src/lib/pricing"
import { hashPassword, randomToken } from "../src/server/crypto"
import { db } from "../src/server/db"
import { cancelOrder, moveShipment, placeOrder, settleCharge, type Contact } from "../src/server/orders"
import { saveSettings } from "../src/server/settings"
import type { SessionUser } from "../src/server/auth"

const DEMO_PASSWORD = "parts-counter-demo"
const taka = (n: number) => Math.round(n * 100)

// Same numbers every run, so screenshots and tests stay comparable.
let state = 7
const rnd = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648)
const pick = <T,>(list: readonly T[]) => list[Math.floor(rnd() * list.length)]

async function main() {
  if ((process.env.APP_URL ?? "").startsWith("https://") && !process.argv.includes("--force")) throw new Error("This looks like a live shop. Demo accounts have a public password, so seeding is refused.")
  if (await db.product.count()) throw new Error("The database already has products. Run `npm run db:reset` to start over.")
  process.env.PAYMENTS_TEST_MODE = "1"

  await saveSettings("shop", {
    name: "Vendora", tagline: "Parts, tools and printers for people who build things", supportPhone: "09600-000000", supportEmail: "hello@vendora.test", whatsappNumber: "8801700000000",
    address: "Level 3, 12 Example Road, Mirpur 10, Dhaka 1216", hours: "Saturday to Thursday, 10 am to 7 pm", brandColor: "#FFC61A", invoiceNote: "Keep this invoice for warranty claims.",
  })
  await saveSettings("checkout", { manualEnabled: true, manualInstructions: "Send the exact amount to bKash 01700-000000 (personal), then enter the transaction ID below." })
  await db.shippingZone.createMany({
    data: [
      { name: "Dhaka", districts: "Dhaka", fee: taka(70), freeOver: taka(5000), eta: "1 to 2 days", position: 1 },
      { name: "Near Dhaka", districts: "Gazipur,Narayanganj,Munshiganj,Manikganj,Narsingdi", fee: taka(100), freeOver: taka(8000), eta: "2 to 3 days", position: 2 },
      { name: "Rest of the country", districts: "", fee: taka(130), freeOver: taka(10000), eta: "3 to 5 days", position: 3 },
    ],
  })
  await db.pickupPoint.create({ data: { name: "Mirpur shop", address: "Level 3, 12 Example Road, Mirpur 10, Dhaka", phone: "09600-000000", hours: "Saturday to Thursday, 10 am to 7 pm" } })

  // People
  const passwordHash = await hashPassword(DEMO_PASSWORD)
  const person = (name: string, email: string, phone: string, role: string, extra = {}) =>
    db.user.create({ data: { name, email, phone, role, passwordHash, emailVerifiedAt: new Date(), phoneVerifiedAt: new Date(), referralCode: randomToken().slice(0, 8), createdAt: addDays(-70), ...extra } })
  const owner = await person("Rezaul Karim", "owner@vendora.test", "8801700000001", "ADMIN")
  const role = await db.staffRole.create({ data: { name: "Order desk", permissions: JSON.stringify(["orders", "support"]) } })
  await person("Tania Ahmed", "staff@vendora.test", "8801700000002", "STAFF", { staffRoleId: role.id })
  const rider = await person("Sohel Rana", "rider@vendora.test", "8801700000003", "RIDER")
  const shopOf = async (name: string, owner: string, email: string, phone: string, about: string, commissionBps: number) => {
    const user = await person(owner, email, phone, "SELLER")
    return db.seller.create({ data: { userId: user.id, name, slug: slugify(name), status: "ACTIVE", about, phone, email, address: "House 4, Example Lane", district: "Dhaka", commissionBps, payoutAccount: phone, approvedAt: addDays(-60), createdAt: addDays(-62) } })
  }
  const sellers = {
    cubes: await shopOf("Cube Corner", "Nafis Iqbal", "seller@vendora.test", "8801700000004", "We are two brothers who compete in speed cubing. Every cube is opened, checked and lubricated before it ships.", 1200),
    print: await shopOf("Layerline", "Mou Akter", "layerline@vendora.test", "8801700000005", "Filament and printing accessories, stored dry and shipped within a day.", 1000),
  }
  const applicant = await person("Rafi Hossain", "applicant@vendora.test", "8801700000006", "CUSTOMER")
  await db.seller.create({ data: { userId: applicant.id, name: "Bogura Batteries", slug: "bogura-batteries", about: "Lithium cells and battery packs, tested before sale.", phone: "8801700000006", address: "Station Road", district: "Bogura" } })

  const names = ["Nadia Rahman", "Tanvir Hasan", "Farhana Akter", "Imran Hossain", "Sadia Islam", "Mahmud Karim", "Ruma Begum", "Arif Chowdhury", "Lamia Sultana", "Shuvo Das", "Priya Saha", "Jahid Alam"]
  const districts = ["Dhaka", "Dhaka", "Dhaka", "Gazipur", "Chattogram", "Sylhet", "Khulna", "Rajshahi", "Narayanganj", "Cumilla"]
  const buyers: { user: SessionUser; address: Contact }[] = []
  for (const [i, name] of names.entries()) {
    const buyer = await person(name, i === 0 ? "buyer@vendora.test" : `customer${i}@vendora.test`, `88017000001${String(i).padStart(2, "0")}`, "CUSTOMER", { tags: i % 5 === 1 ? "school" : i % 5 === 3 ? "wholesale" : "", marketingOptIn: i % 2 === 0, createdAt: addDays(-65 + i * 4) })
    const address = { name, phone: buyer.phone!, line1: `House ${10 + i}, Road ${2 + (i % 9)}`, area: pick(["Mirpur", "Uttara", "Sadar", "Mohammadpur", "Station Road"]), district: districts[i % districts.length] }
    await db.address.create({ data: { userId: buyer.id, isDefault: true, ...address } })
    buyers.push({ user: { id: buyer.id, name, email: buyer.email, phone: buyer.phone, role: "CUSTOMER", permissions: [], seller: null, walletBalance: 0 }, address: { ...address, email: buyer.email } })
  }

  // Catalogue
  const catId = new Map<string, string>()
  for (const [i, [slug, name, image, description]] of categories.entries()) catId.set(slug, (await db.category.create({ data: { slug, name, description, image: `/demo/${image}.webp`, position: i } })).id)
  const brandId = new Map<string, string>()
  for (const name of new Set(products.flatMap((p) => p.brand ?? []))) brandId.set(name, (await db.brand.create({ data: { name, slug: slugify(name) } })).id)
  const created: Prisma.ProductGetPayload<{ include: { variants: true } }>[] = []
  for (const [i, p] of products.entries()) {
    const stock = p.variants ? p.variants.reduce((n, v) => n + v[3], 0) : p.stock
    const settled = settleOptionPrices(taka(p.price), (p.variants ?? []).map(([name, sku, price, stock], position) => ({ name, sku, price: price == null ? null : taka(price), costPrice: price == null ? null : taka(Math.round((p.cost * price) / p.price)), stock, position })))
    const product = await db.product.create({
      data: {
        name: p.name, slug: slugify(p.name), sku: p.sku, status: "ACTIVE", summary: p.summary, description: p.text, specs: JSON.stringify(p.specs.split(";").map((s) => s.split("="))),
        price: settled.price, costPrice: taka(p.cost), compareAtPrice: p.was ? taka(p.was) : null, stock, lowStockAt: p.price > 5000 ? 3 : 8, minQty: p.minQty ?? 1, unit: p.unit ?? "pc", image: `/demo/${p.img}.webp`,
        warrantyMonths: p.warranty ?? 0, isFeatured: Boolean(p.featured), categoryId: catId.get(p.cat)!, brandId: p.brand ? brandId.get(p.brand) : null, sellerId: p.seller ? sellers[p.seller].id : null, createdAt: addDays(-60 + i * 0.8),
        tiers: { create: (p.tiers ?? []).map(([minQty, price]) => ({ minQty, price: taka(price) })) },
        variants: { create: settled.options },
      },
      include: { variants: true },
    })
    for (const line of product.variants.length ? product.variants : [null]) {
      const amount = line?.stock ?? stock
      if (amount) await db.stockMovement.create({ data: { productId: product.id, variantId: line?.id, variantName: line?.name, delta: amount, balance: amount, reason: "RESTOCK", note: "Opening stock", actorName: owner.name, createdAt: product.createdAt } })
    }
    created.push(product)
  }
  const bySku = (sku: string) => created.find((p) => p.sku === sku)!

  // Offers
  await db.coupon.createMany({
    data: [
      { code: "WELCOME100", description: "৳100 off a first order over ৳1,000", type: "FIXED", value: taka(100), minSubtotal: taka(1000), perCustomerLimit: 1 },
      { code: "CLASS10", description: "10% off for schools, up to ৳2,000", type: "PERCENT", value: 1000, minSubtotal: taka(5000), maxDiscount: taka(2000) },
      { code: "FREESHIP", description: "Free delivery over ৳2,000", type: "FREE_SHIPPING", minSubtotal: taka(2000), endsAt: addDays(30) },
    ],
  })
  await db.deal.create({
    data: {
      title: "Workbench week", startsAt: addDays(-2), endsAt: addDays(5),
      items: { create: [["SOLDER-75", 4890], ["DT9205A", 590], ["SCREW-PRO", 1090], ["HANDS-LED", 850]].map(([sku, price]) => ({ productId: bySku(sku as string).id, price: taka(price as number) })) },
    },
  })

  // Orders: placed and delivered through the real services, then moved back in time.
  const admin = { name: owner.name }
  for (let i = 0; i < 64; i++) {
    const daysAgo = 58 - i * 0.92 + rnd() * 0.5
    const { user, address } = buyers[Math.floor(rnd() * rnd() * buyers.length)]
    const wanted = new Map<string, { productId: string; variantId: string; qty: number }>()
    for (let n = 0; n < 1 + Math.floor(rnd() * 3.4); n++) {
      const product = await db.product.findUniqueOrThrow({ where: { id: pick(created).id }, include: { variants: { where: { stock: { gt: 0 } } } } })
      const variant = product.variants.length ? pick(product.variants) : null
      const available = variant?.stock ?? product.stock
      const qty = Math.max(product.minQty, product.price < 50000 ? 1 + Math.floor(rnd() * 11) : 1)
      if (available >= qty && (variant || !(await db.productVariant.count({ where: { productId: product.id } })))) wanted.set(product.id, { productId: product.id, variantId: variant?.id ?? "", qty })
    }
    if (!wanted.size) continue
    const cart = await db.cart.create({ data: { tokenHash: randomToken(), items: { create: [...wanted.values()] } } })
    const method = rnd() < 0.62 ? "COD" : "TEST"
    const order = await placeOrder({ ...address, method }, user, cart.id).catch(() => null)
    await db.cart.delete({ where: { id: cart.id } })
    if (!order) continue
    if (method === "TEST" && daysAgo > 0.6) {
      const payment = await db.payment.create({ data: { orderId: order.id, provider: "TEST", amount: order.total } })
      await settleCharge(payment.id, `DEMO${order.code.replaceAll("-", "")}`)
      await db.payment.update({ where: { id: payment.id }, data: { provider: "BKASH" } })
    }
    // Paid through the test gateway, then relabelled so that reports read like a real shop.
    if (method === "TEST") await db.order.update({ where: { id: order.id }, data: { paymentMethod: "BKASH" } })
    const target = daysAgo > 6 ? (rnd() < 0.08 ? "CANCELLED" : "DELIVERED") : daysAgo > 3 ? "SHIPPED" : daysAgo > 1.6 ? "PACKED" : daysAgo > 0.8 ? "CONFIRMED" : "PENDING"
    if (target === "CANCELLED") await cancelOrder(order.id, "Customer changed their mind", admin)
    else for (const parcel of await db.shipment.findMany({ where: { orderId: order.id } })) {
      const path = ["CONFIRMED", "PACKED", "SHIPPED", "DELIVERED"] as const
      for (const to of path.slice(0, path.indexOf(target as never) + 1)) {
        if (to === "CONFIRMED" && parcel.status === "CONFIRMED") continue
        await moveShipment(parcel.id, { to, ...(to === "SHIPPED" ? (address.district === "Dhaka" ? { riderId: rider.id } : { courier: "Steadfast", trackingCode: `SF${100000 + i * 37}` }) : {}) }, admin)
      }
    }
    // Backdate everything this order touched.
    const at = (offset: number) => new Date(Math.min(Date.now() - 60000, Date.now() - daysAgo * DAY + offset * DAY))
    await db.order.update({ where: { id: order.id }, data: { createdAt: at(0) } })
    for (const [n, event] of (await db.orderEvent.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "asc" } })).entries()) await db.orderEvent.update({ where: { id: event.id }, data: { createdAt: at(n * 0.6) } })
    await db.shipment.updateMany({ where: { orderId: order.id }, data: { createdAt: at(0) } })
    await db.shipment.updateMany({ where: { orderId: order.id, deliveredAt: { not: null } }, data: { shippedAt: at(1.4), deliveredAt: at(2.8) } })
    await db.payment.updateMany({ where: { orderId: order.id }, data: { createdAt: at(method === "COD" ? 2.8 : 0.01) } })
    await db.stockMovement.updateMany({ where: { reference: order.code }, data: { createdAt: at(0) } })
    await db.sellerEntry.updateMany({ where: { orderCode: order.code }, data: { createdAt: at(2.8) } })
    await db.riderEntry.updateMany({ where: { orderCode: order.code }, data: { createdAt: at(2.8) } })
  }

  // The rider hands in his cash now and then.
  const cash = await db.riderEntry.aggregate({ where: { riderId: rider.id, createdAt: { lt: addDays(-13) } }, _sum: { amount: true } })
  await db.riderEntry.create({ data: { riderId: rider.id, type: "HANDED_OVER", amount: -(cash._sum.amount ?? 0), createdAt: addDays(-13) } })

  // Reviews only from people who received the product.
  const said = [[5, "Exactly as described and well packed."], [4, "Works fine. The delivery took a day longer than I hoped."], [5, "Used it in a class of thirty, no failures so far."], [3, "Does the job, but the instructions could be better."], [5, "Second time I have ordered this."], [4, "Good quality for the price."], [2, "Mine arrived with a bent pin. It straightened easily, but still."]] as const
  const received = await db.orderItem.findMany({ where: { order: { status: "DELIVERED" }, productId: { not: null } }, include: { order: true } })
  const seen = new Set<string>()
  for (const item of received) {
    const key = `${item.productId}:${item.order.userId}`
    if (seen.has(key) || rnd() > 0.5) continue
    seen.add(key)
    const [rating, body] = pick(said)
    await db.review.create({ data: { productId: item.productId!, userId: item.order.userId!, rating, body, status: rnd() < 0.86 ? "PUBLISHED" : "PENDING", createdAt: new Date(Math.min(Date.now() - 3600_000, item.order.createdAt.getTime() + 5 * DAY)) } })
  }
  for (const product of created) {
    const stats = await db.review.aggregate({ where: { productId: product.id, status: "PUBLISHED" }, _avg: { rating: true }, _count: true })
    if (stats._count) await db.product.update({ where: { id: product.id }, data: { ratingAvg: stats._avg.rating ?? 0, ratingCount: stats._count } })
  }
  const ask = (sku: string, body: string, answer?: string) => db.question.create({ data: { productId: bySku(sku).id, userId: pick(buyers).user.id, body, ...(answer ? { answer, answeredBy: "Vendora", answeredAt: addDays(-3) } : {}) } })
  await ask("RPI5", "Does this come with a power supply?", "No, the board comes alone. It needs a 5 V 5 A USB-C supply.")
  await ask("NODEMCU", "Will this work with the Arduino IDE?", "Yes. Add the ESP8266 boards package, then choose NodeMCU 1.0.")
  await ask("PLA-1KG", "Is the spool cardboard or plastic?")

  // A return, a message, a payout request
  const returnable = received.filter((r) => r.unitPrice < 200000).at(-1)
  if (returnable) await db.returnRequest.create({ data: { orderId: returnable.orderId, orderItemId: returnable.id, userId: returnable.order.userId!, qty: 1, reason: "Does not work", details: "The power light comes on but nothing else happens.", createdAt: addDays(-1) } })
  await db.conversation.create({
    data: {
      subject: "Quote for a school robotics lab", userId: buyers[1].user.id, name: buyers[1].user.name, email: buyers[1].user.email, phone: buyers[1].user.phone, lastMessageAt: addDays(-0.2),
      messages: { create: [{ fromStaff: false, authorName: buyers[1].user.name, body: "Hello, we are setting up a lab for 40 students. We need 20 NodeMCU boards, 20 breadboards and 40 ultrasonic sensors. Can you give us a price with delivery to Gazipur?", createdAt: addDays(-0.2) }] },
    },
  })
  await db.payout.create({ data: { sellerId: sellers.cubes.id, amount: taka(1000), method: "BKASH", account: "8801700000004", createdAt: addDays(-1) } })

  // Content
  await db.banner.createMany({
    data: [
      { placement: "HOME_HERO", position: 1, title: "Parts for your next build", body: "Boards, sensors, motors and the small parts in between.", cta: "Shop boards and kits", href: "/category/boards", image: "/photos/parts.webp" },
      { placement: "HOME_HERO", position: 2, title: "Print it at home", body: "3D printers, printing pens and filament.", cta: "Shop 3D printing", href: "/category/printing", image: "/photos/printing.webp", tone: "light", align: "right" },
      { placement: "HOME_HERO", position: 3, title: "See it from above", body: "DJI Mini drones and spare batteries.", cta: "Shop drones", href: "/category/drones", image: "/photos/drone.webp" },
      { placement: "HOME_TILE", position: 1, title: "Speed cubes", body: "From 2x2 to 4x4, pyraminx and timers.", cta: "See cubes", href: "/category/cubes", image: "/photos/cube.webp" },
      { placement: "HOME_TILE", position: 2, title: "Labels for your parcels", body: "100 x 150 mm rolls, the size couriers use.", cta: "See label rolls", href: "/category/labels", image: "/photos/parcels.webp" },
      { placement: "HOME_TILE", position: 3, title: "Tools for the bench", body: "Wire strippers, multimeters and soldering stations.", cta: "See tools", href: "/category/tools", image: "/photos/tools.webp" },
      { placement: "HOME_KIT", position: 1, title: "A robot that sees where it is going", body: "The main parts for a robot like this one. You also need batteries, an edge connector for the micro:bit and a base, for example from plywood or a 3D printer.", cta: "All motors and wheels", href: "/category/motors", image: "/photos/parts-all.webp", imageAfter: "/photos/robot.webp", products: "MBIT-V2 @64,16\nHCSR04 @15,36\nTT-WHEEL x2 @86,70\nL298N\nJUMP-65 @52,50" },
    ],
  })
  await db.page.createMany({ data: pages.map((p, position) => ({ ...p, position })) })
  await db.post.createMany({ data: posts.map((p, i) => ({ ...p, isPublished: true, authorName: "Vendora", publishedAt: addDays(-4 - i * 9) })) })
  await db.subscriber.createMany({ data: buyers.slice(0, 5).map((b) => ({ email: b.user.email!, token: randomToken() })) })

  const [orders, items] = [await db.order.count(), await db.orderItem.count()]
  console.log(`\nDemo shop ready: ${created.length} products, ${orders} orders with ${items} lines.\nThe demo accounts and their password are at the top of prisma/seed.ts.`)
}
main().catch((e) => { console.error(e); process.exitCode = 1 }).finally(() => db.$disconnect())
