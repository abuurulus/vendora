import { beforeAll, describe, expect, it } from "vitest"
import { code128, SYMBOLS } from "@/lib/barcode"
import { parseCsv, toCsv } from "@/lib/csv"
import { parseKit } from "@/lib/kit"
import { orderAmounts } from "@/lib/pricing"
import { can } from "@/server/auth"
import { addKitToCart } from "@/server/cart"
import { listProducts } from "@/server/catalog"
import { db } from "@/server/db"
import { moveShipment, placeOrder } from "@/server/orders"
import { adjustStock, changePrices, importProducts, productInput, saveProduct } from "@/server/products"
import { salesReport, soldLately } from "@/server/reports"
import { requestPayout, sellerBalance, settlePayout } from "@/server/sellers"
import { contact, makeCart, makeProduct, makeSeller, makeUser, shopDefaults, stockOf, unique } from "./helpers"

beforeAll(shopDefaults)
const staff = { name: "Staff", sellerId: null }
const ledgerOf = async (productId: string) => (await db.stockMovement.aggregate({ where: { productId }, _sum: { delta: true } }))._sum.delta ?? 0

async function form(over: Record<string, unknown> = {}) {
  const category = await db.category.upsert({ where: { slug: "test" }, create: { name: "Test", slug: "test" }, update: {} })
  const sku = unique("sku")
  return productInput.parse({ name: sku, sku, categoryId: category.id, status: "ACTIVE", price: "100", lowStockAt: "2", minQty: "1", unit: "pc", warrantyMonths: "0", ...over })
}

describe("lists in the shop", () => {
  it("puts chosen products first, and calls popular only what really sold", async () => {
    const word = unique("list")
    for (const [name, data] of [["plain", {}], ["sold", { soldCount: 9 }], ["chosen", { isFeatured: true }]] as const)
      await db.product.update({ where: { id: (await makeProduct()).id }, data: { name: `${word} ${name}`, ...data } })
    const order = async (sort?: string) => (await listProducts({ q: word, sort })).items.map((p) => p.name.split(" ")[1])
    expect(await order()).toEqual(["chosen", "sold", "plain"])
    expect((await order("popular"))[0]).toBe("sold")
  })
})

describe("the parts list on the home page", () => {
  it("reads code, number and place in the photo", () => {
    expect(parseKit("HCSR04 x2 @15,36\n\n  L298N \r\nJUMP-65 @150,66\nnot a code")).toMatchObject([
      { sku: "HCSR04", qty: 2, spot: { x: 15, y: 36 } }, { sku: "L298N", qty: 1, spot: null }, { sku: "JUMP-65", qty: 1, spot: { x: 100, y: 66 } }, { sku: null, line: "not a code" },
    ])
  })
  it("adds the right number of every part, and names what is short", async () => {
    const [wheel, board, rare, options] = [await makeProduct({ stock: 9 }), await makeProduct({ stock: 5 }), await makeProduct({ stock: 1 }), await makeProduct({ variants: [4, 4] })]
    const cartId = await makeCart([{ productId: board.id, qty: 1 }])
    const inCart = async () => Object.fromEntries((await db.cartItem.findMany({ where: { cartId } })).map((i) => [i.productId, i.qty]))
    await addKitToCart(cartId, `${wheel.sku} x4\n${board.sku}\n${options.sku}\n${rare.sku} x2\nGONE-1 x3`)
    expect(await inCart()).toEqual({ [wheel.id]: 4, [board.id]: 2 })
    await addKitToCart(cartId, rare.sku)
    await expect(addKitToCart(cartId, `${rare.sku}\n${board.sku}`)).rejects.toThrow(`not enough stock of ${rare.name}. The other parts are in your cart`)
    expect(await inCart()).toEqual({ [wheel.id]: 4, [board.id]: 3, [rare.id]: 1 })
    await expect(addKitToCart(cartId, "GONE-1")).rejects.toThrow("not enough stock of these parts")
  })
})

describe("the product editor", () => {
  it("keeps price, stock and ledger right while options come and go", async () => {
    const input = await form({ price: "120", variants: [{ name: "Small", sku: unique("s"), price: "80", costPrice: "50", stock: "4" }, { name: "Large", sku: unique("l"), price: "", stock: "6" }] })
    const { id } = await saveProduct(input, staff)
    const made = await db.product.findUniqueOrThrow({ where: { id }, include: { variants: { orderBy: { position: "asc" } } } })
    expect([made.price, made.stock, await ledgerOf(id)]).toEqual([8000, 10, 10])
    expect(made.variants.map((v) => [v.price, v.costPrice, v.stock])).toEqual([[8000, 5000, 4], [12000, null, 6]])

    const kept = made.variants[1]
    await saveProduct({ ...input, id, variants: [{ id: kept.id, name: kept.name, sku: kept.sku, price: null, costPrice: null, stock: 999 }] }, staff)
    expect([await stockOf(id), await ledgerOf(id)]).toEqual([6, 6]) // "Small" left with its 4 pieces, and the 999 typed for a saved option is ignored
  })
  it("refuses codes that are taken and bulk prices that go up", async () => {
    const other = await makeProduct()
    await expect(saveProduct(await form({ sku: other.sku }), staff)).rejects.toThrow("already used")
    await expect(saveProduct(await form({ tiers: [{ minQty: "5", price: "90" }, { minQty: "10", price: "95" }] }), staff)).rejects.toThrow("Bulk prices")
  })
  it("lets sellers change their own products only, and sends changes to staff first", async () => {
    const [mine, theirs] = [await makeSeller(), await makeSeller()]
    const by = { name: mine.name, sellerId: mine.id, review: true }
    const input = await form()
    const saved = await saveProduct(input, by)
    expect(saved.status).toBe("REVIEW")
    await expect(saveProduct({ ...input, id: (await makeProduct({ sellerId: theirs.id })).id }, by)).rejects.toThrow("no longer exists")
    await expect(adjustStock({ productId: (await makeProduct()).id, variantId: "", how: "ADD", qty: 5, note: "" }, by)).rejects.toThrow("no longer exists")
  })
})

describe("stock corrections", () => {
  it("records only the difference after a count, and never goes below zero", async () => {
    const p = await makeProduct({ stock: 10 })
    await adjustStock({ productId: p.id, variantId: "", how: "COUNT", qty: 7, note: "" }, staff)
    expect([await stockOf(p.id), await ledgerOf(p.id)]).toEqual([7, -3])
    await expect(adjustStock({ productId: p.id, variantId: "", how: "REMOVE", qty: 8, note: "" }, staff)).rejects.toThrow("Only 7")
  })
  it("changes prices by a percentage in whole taka", async () => {
    const p = await makeProduct({ price: 9900 })
    await db.priceTier.create({ data: { productId: p.id, minQty: 10, price: 9000 } })
    await changePrices([p.id], 500)
    expect(await db.product.findUnique({ where: { id: p.id }, include: { tiers: true } })).toMatchObject({ price: 10400, tiers: [{ price: 9500 }] })
  })
})

describe("spreadsheets", () => {
  it("reads back exactly what it wrote, and defuses formulas", () => {
    const row = ['Cable, 2 m "pro"', "=HYPERLINK(1)", "এক\nদুই", "", "5"]
    const text = toCsv(["a", "b", "c", "d", "e"], [row])
    expect(text).toContain("'=HYPERLINK(1)")
    expect(parseCsv(text)).toEqual([{ a: row[0], b: row[1], c: row[2], d: "", e: "5" }])
    expect(parseCsv("SKU;Old price\nA1;12,50")).toEqual([{ sku: "A1", old_price: "12,50" }])
  })
  it("adds new products, updates known ones, leaves empty cells alone and explains bad lines", async () => {
    const [known, fresh] = [await makeProduct({ price: 5000, stock: 3 }), unique("new")]
    const report = await importProducts(`sku,name,category,price,stock,cost\n${known.sku},,,,8,\n${fresh},Fresh one,test,45.50,2,30\nX-1,No price,test,,1,\n${known.sku},,nowhere,,,`, staff)
    expect([report.created, report.updated]).toEqual([1, 1])
    expect(report.problems).toEqual([expect.stringContaining("Line 4 (X-1)"), expect.stringContaining("nowhere")])
    expect(await db.product.findUnique({ where: { id: known.id } })).toMatchObject({ name: known.name, price: 5000, stock: 8 })
    expect(await db.product.findUnique({ where: { sku: fresh } })).toMatchObject({ price: 4550, stock: 2, costPrice: 3000 })
    expect(await ledgerOf(known.id)).toBe(5)
  })
})

describe("reports", () => {
  it("adds up, uses what each option cost, and leaves cancelled orders out", async () => {
    const from = new Date()
    const p = await makeProduct({ price: 10000, variants: [10, 10] })
    await db.product.update({ where: { id: p.id }, data: { costPrice: 6000 } })
    await db.productVariant.update({ where: { id: p.variants[1].id }, data: { costPrice: 9000 } })
    const user = await makeUser()
    const buy = async (variant: number, qty: number) => placeOrder({ ...contact, method: "COD" }, user, await makeCart([{ productId: p.id, variantId: p.variants[variant].id, qty }]))
    await buy(0, 2); await buy(1, 1)
    const dropped = await buy(0, 1)
    await moveShipment((await db.shipment.findFirstOrThrow({ where: { orderId: dropped.id } })).id, { to: "CANCELLED", reason: "Test" }, staff)

    const { figures: f, products } = await salesReport(from, new Date(Date.now() + 1000))
    expect(f).toMatchObject({ orders: 2, items: 3, net: 30000 + 2 * 7000, margin: 2 * 4000 + 1000 })
    expect(f.products - f.discount + f.delivery + f.vat - f.takenBack).toBe(f.net)
    expect(products.find((r) => r.key === p.id)).toMatchObject({ qty: 3, sales: 30000 })
    const sold = await soldLately([p.id])
    expect([sold.get(p.id), sold.get(p.variants[0].id), sold.get(p.variants[1].id)]).toEqual([3, 2, 1])
  })
  it("shows a cancelled parcel as a line, so that an order's amounts always add up", () => {
    const order = { channel: "WEB", subtotal: 100000, discount: 10000, couponCode: "TEN", shippingFee: 7000, tax: 0, walletUsed: 2000, total: 60000 }
    const lines = orderAmounts(order)
    expect(lines).toContainEqual(["Cancelled", -35000])
    expect(lines.reduce((n, [, amount]) => n + amount, 0)).toBe(order.total)
    expect(orderAmounts({ ...order, channel: "POS", discount: 0, couponCode: null, shippingFee: 0, walletUsed: 0, total: 100000 })).toEqual([["Products", 100000]])
  })
})

describe("payouts", () => {
  it("never promises or pays the same money twice", async () => {
    const [seller, admin] = [await makeSeller(), await makeUser("ADMIN")]
    await db.seller.update({ where: { id: seller.id }, data: { payoutAccount: "8801700000000" } })
    await db.sellerEntry.create({ data: { sellerId: seller.id, type: "SALE", amount: 50000 } })
    const asked = await Promise.allSettled([requestPayout(seller.id, 40000, 10000), requestPayout(seller.id, 40000, 10000)])
    expect(asked.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    const payout = await db.payout.findFirstOrThrow({ where: { sellerId: seller.id } })
    await settlePayout(payout.id, true, "TX1", admin)
    await expect(settlePayout(payout.id, true, "TX1", admin)).rejects.toThrow("already")
    expect(await sellerBalance(seller.id)).toEqual({ balance: 10000, requested: 0, available: 10000 })
  })
})

describe("who may do what", () => {
  it("gives owners everything, staff their role, and nobody else anything", async () => {
    const [owner, desk, customer] = [await makeUser("ADMIN"), await makeUser("STAFF", 0, ["orders"]), await makeUser("CUSTOMER", 0, ["orders"])]
    expect([can(owner, "settings"), can(desk, "orders"), can(desk, "payments"), can(customer, "orders")]).toEqual([true, true, false, false])
  })
})

describe("barcodes", () => {
  it("draws valid Code 128 symbols with the right check digit", () => {
    expect(new Set(SYMBOLS).size).toBe(SYMBOLS.length)
    for (const s of SYMBOLS) expect([...s].reduce((n, w) => n + Number(w), 0)).toBe(11)
    const { bars, width } = code128("PJJ123C")
    expect(width).toBe(9 * 11 + 13)
    const check = bars.filter(([x]) => x >= 8 * 11 && x < 9 * 11).map(([, w]) => w)
    expect(check).toEqual([0, 2, 4].map((i) => Number(SYMBOLS[55][i]))) // 879 mod 103
    expect(code128("বাংলা").bars).toEqual([])
  })
})
