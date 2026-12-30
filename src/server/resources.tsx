import type { ReactNode } from "react"
import { DISTRICTS, PERMISSIONS, type Permission } from "@/lib/constants"
import type { FieldDef } from "@/lib/field-def"
import { count, day, dayTime, money, parseJson, percent, slugify } from "@/lib/format"
import { parseKit } from "@/lib/kit"
import type { Needs } from "./auth"
import { db } from "./db"
import { UserError } from "./errors"

/**
 * The simple admin screens: a list, a form and a delete button, described as data.
 * To add one, add an entry here. Screens with their own logic (orders, products, stock…) have their own pages.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any
export type Resource = {
  permission: Needs; title: string; one: string; intro: string
  table: () => { findMany: (a: object) => Promise<Row[]>; findUnique: (a: object) => Promise<Row>; create: (a: object) => Promise<Row>; update: (a: object) => Promise<Row>; delete: (a: object) => Promise<Row>; count: (a: object) => Promise<number> }
  orderBy: object | object[]; search?: string[]; include?: object; canAdd?: boolean
  fields: (id: string | null) => Promise<FieldDef[]> | FieldDef[]
  name: (row: Row) => string
  columns: { label: string; num?: boolean; cell: (row: Row) => ReactNode }[]
  /** Last changes before saving, such as filling in the web address. */
  prepare?: (data: Row, id: string | null) => Promise<void> | void
  /** Turns a stored row into form values where they differ. */
  load?: (row: Row) => Row
  publicUrl?: (row: Row) => string
}
const table = (t: unknown) => () => t as ReturnType<Resource["table"]>
const yes = (on: boolean, text = "On", off = "Off") => <span className={on ? "font-semibold text-good" : "text-muted"}>{on ? text : off}</span>
const PLACES = { HOME_HERO: "Big picture at the top", HOME_TILE: "Photo tile", HOME_KIT: "Parts list with two photos" }
const withSlug = (from: string) => (data: Row) => { data.slug ||= slugify(data[from]); if (!data.slug) throw new UserError("Enter a web address using a to z and numbers.", { slug: "Use a to z and numbers" }) }
const shown: FieldDef = { name: "isActive", label: "Show it in the shop", kind: "flag" }
const order: FieldDef = { name: "position", label: "Position", kind: "number", required: true, hint: "Lower numbers come first." }
const slug: FieldDef = { name: "slug", label: "Web address", kind: "slug", hint: "Leave empty to make it from the name." }
const marks = "Start a line with ## for a heading or - for a list. **bold** and [link text](/address) also work."

export const RESOURCES: Record<string, Resource> = {
  categories: {
    permission: "catalog", title: "Categories", one: "category", intro: "The first level becomes the drawers on the home page.", table: table(db.category), orderBy: [{ position: "asc" }, { name: "asc" }], search: ["name"], include: { parent: true, _count: { select: { products: true } } },
    name: (r) => r.name, prepare: withSlug("name"), publicUrl: (r) => `/category/${r.slug}`,
    fields: async (id) => [
      { name: "name", label: "Name", kind: "text", required: true, max: 60 }, slug,
      { name: "parentId", label: "Inside", kind: "select", nullable: true, options: [{ value: "", label: "Top level" }, ...(await db.category.findMany({ where: { parentId: null, NOT: { id: id ?? "" } }, orderBy: { position: "asc" } })).map((c) => ({ value: c.id, label: c.name }))] },
      { name: "commissionBps", label: "Commission for sellers, %", kind: "percent", hint: "Leave empty to use the shop's normal rate." },
      { name: "description", label: "Description", kind: "textarea", rows: 2, max: 300, wide: true }, { name: "image", label: "Photo", kind: "image", nullable: true, wide: true }, order, shown,
    ],
    columns: [{ label: "Inside", cell: (r) => r.parent?.name ?? "" }, { label: "Products", num: true, cell: (r) => count(r._count.products) }, { label: "Commission", num: true, cell: (r) => (r.commissionBps == null ? "Normal" : percent(r.commissionBps)) }, { label: "In the shop", cell: (r) => yes(r.isActive) }],
  },
  brands: {
    permission: "catalog", title: "Brands", one: "brand", intro: "Used for filters and brand pages.", table: table(db.brand), orderBy: { name: "asc" }, search: ["name"], include: { _count: { select: { products: true } } },
    name: (r) => r.name, prepare: withSlug("name"), publicUrl: (r) => `/brand/${r.slug}`, fields: () => [{ name: "name", label: "Name", kind: "text", required: true, max: 60 }, slug, shown],
    columns: [{ label: "Products", num: true, cell: (r) => count(r._count.products) }, { label: "In the shop", cell: (r) => yes(r.isActive) }],
  },
  coupons: {
    permission: "marketing", title: "Discount codes", one: "code", intro: "Customers type these in the cart.", table: table(db.coupon), orderBy: { createdAt: "desc" }, search: ["code", "description"], name: (r) => r.code,
    fields: () => [
      { name: "code", label: "Code", kind: "text", required: true, max: 30, hint: "Letters and numbers, for example SCHOOL10." }, { name: "description", label: "What it is for", kind: "text", max: 120 },
      { name: "type", label: "Kind", kind: "select", required: true, options: [{ value: "PERCENT", label: "Percent off" }, { value: "FIXED", label: "Fixed amount off" }, { value: "FREE_SHIPPING", label: "Free delivery" }] },
      { name: "value", label: "Percent, or amount in taka", kind: "text", hint: "Leave empty for free delivery." },
      { name: "minSubtotal", label: "Smallest order", kind: "money", hint: "Leave empty for any order." }, { name: "maxDiscount", label: "Largest discount", kind: "money" }, { name: "usageLimit", label: "Can be used this many times", kind: "number", min: 1 }, { name: "perCustomerLimit", label: "Times per customer", kind: "number", min: 1, hint: "Customers must sign in when this is set." },
      { name: "startsAt", label: "Starts", kind: "date" }, { name: "endsAt", label: "Ends", kind: "date" }, { name: "isActive", label: "Code works", kind: "flag" },
    ],
    load: (r) => ({ ...r, value: r.type === "FREE_SHIPPING" ? "" : String(r.value / 100) }),
    prepare: (d) => {
      d.code = String(d.code).toUpperCase().replace(/\s/g, "")
      if (!/^[A-Z0-9-]{3,30}$/.test(d.code)) throw new UserError("Use 3 to 30 letters, numbers or hyphens.", { code: "Use 3 to 30 letters, numbers or hyphens" })
      const value = d.type === "FREE_SHIPPING" ? 0 : Math.round(Number(d.value) * 100)
      if (d.type !== "FREE_SHIPPING" && !(value > 0 && (d.type === "FIXED" || value <= 10000))) throw new UserError("Enter how much to take off.", { value: d.type === "PERCENT" ? "Enter 1 to 100" : "Enter an amount" })
      if (d.startsAt && d.endsAt && d.endsAt <= d.startsAt) throw new UserError("The end must be after the start.", { endsAt: "Must be after the start" })
      d.value = value
      d.minSubtotal ??= 0
    },
    columns: [
      { label: "Discount", cell: (r) => (r.type === "FREE_SHIPPING" ? "Free delivery" : r.type === "PERCENT" ? percent(r.value) : money(r.value)) }, { label: "Smallest order", num: true, cell: (r) => (r.minSubtotal ? money(r.minSubtotal) : "Any") },
      { label: "Used", num: true, cell: (r) => (r.usageLimit ? `${r.usedCount} of ${r.usageLimit}` : r.usedCount) }, { label: "Ends", cell: (r) => (r.endsAt ? day(r.endsAt) : "Never") }, { label: "Works", cell: (r) => yes(r.isActive && (!r.endsAt || r.endsAt > new Date()), "Yes", "No") },
    ],
  },
  banners: {
    permission: "marketing", title: "Banners", one: "banner", intro: "The pictures on the home page. Several big pictures take turns. Up to three photo tiles are shown, the first one is the largest. There is room for one parts list.", table: table(db.banner), orderBy: [{ placement: "asc" }, { position: "asc" }], name: (r) => r.title,
    fields: () => [
      { name: "title", label: "Title", kind: "text", required: true, max: 80 }, { name: "body", label: "Text", kind: "text", max: 200 }, { name: "placement", label: "Place", kind: "select", options: Object.entries(PLACES).map(([value, label]) => ({ value, label })) },
      { name: "href", label: "Opens this page", kind: "text", required: true, hint: "For example /category/tools" }, { name: "cta", label: "Link text", kind: "text", max: 40 }, order, { name: "startsAt", label: "Show from", kind: "date" }, { name: "endsAt", label: "Show until", kind: "date" }, { name: "image", label: "Photo", kind: "image", nullable: true, wide: true, hint: "For the big picture: at least 2000 pixels wide, with a calm area where the text goes" },
      { name: "align", label: "Text on the big picture", kind: "select", options: [{ value: "left", label: "On the left" }, { value: "right", label: "On the right" }] }, { name: "tone", label: "Colour of that text", kind: "select", options: [{ value: "dark", label: "Black, for a light photo" }, { value: "light", label: "White, for a dark photo" }] },
      { name: "products", label: "Parts list: the products", kind: "textarea", rows: 6, max: 1000, wide: true, hint: "One per line: the product's code, how many, and where it is in the second photo. HCSR04 x2 @15,36 means two pieces, 15% from the left and 36% from the top." },
      { name: "imageAfter", label: "Parts list: second photo, the finished thing", kind: "image", nullable: true, wide: true }, shown,
    ],
    prepare: async (d) => {
      if (!/^(\/(?!\/)|https:\/\/)/.test(d.href)) throw new UserError("Start the page address with / or https://", { href: "Start with / or https://" })
      if (!d.image) throw new UserError("Add a photo.", { image: "Add a photo" })
      if (d.placement !== "HOME_KIT") return
      if (!d.imageAfter) throw new UserError("A parts list needs a second photo.", { imageAfter: "Add the photo of the finished thing" })
      const lines = parseKit(d.products ?? "")
      if (lines.length > 20) throw new UserError("A parts list has room for 20 products.", { products: "Up to 20 products" })
      const twice = lines.find((l, i) => l.sku && lines.findIndex((m) => m.sku === l.sku) < i)
      if (twice) throw new UserError(`${twice.sku} is in the list twice. Write the number behind it, like ${twice.sku} x2.`, { products: `${twice.sku} is there twice` })
      const known = await db.product.findMany({ where: { sku: { in: lines.flatMap((l) => l.sku ?? []) }, variants: { none: { isActive: true } } }, select: { sku: true } })
      const wrong = lines.find((l) => !known.some((p) => p.sku === l.sku))
      if (wrong || !lines.length) throw new UserError(wrong ? `Check this line: ${wrong.line}. Use the code of a product without options.` : "Enter the products of the parts list.", { products: wrong ? `Check: ${wrong.line}` : "Enter at least one product" })
    },
    columns: [{ label: "Place", cell: (r) => PLACES[r.placement as keyof typeof PLACES] ?? r.placement }, { label: "Opens", cell: (r) => r.href }, { label: "Until", cell: (r) => (r.endsAt ? day(r.endsAt) : "No end") }, { label: "In the shop", cell: (r) => yes(r.isActive) }],
  },
  pages: {
    permission: "content", title: "Pages", one: "page", intro: "Information pages such as delivery and returns.", table: table(db.page), orderBy: { position: "asc" }, search: ["title"], name: (r) => r.title, prepare: withSlug("title"), publicUrl: (r) => `/pages/${r.slug}`,
    fields: () => [{ name: "title", label: "Title", kind: "text", required: true, max: 80 }, slug, { name: "body", label: "Text", kind: "textarea", rows: 18, wide: true, hint: marks }, order, { name: "isPublished", label: "Published", kind: "flag" }, { name: "showInFooter", label: "Link in the footer", kind: "flag" }],
    columns: [{ label: "Address", cell: (r) => `/pages/${r.slug}` }, { label: "Changed", cell: (r) => day(r.updatedAt) }, { label: "Published", cell: (r) => yes(r.isPublished, "Yes", "No") }],
  },
  guides: {
    permission: "content", title: "Guides", one: "guide", intro: "Articles that help people choose. The newest three appear on the home page.", table: table(db.post), orderBy: { publishedAt: "desc" }, search: ["title"], name: (r) => r.title, publicUrl: (r) => `/blog/${r.slug}`,
    prepare: (d) => { withSlug("title")(d); d.publishedAt ??= new Date() },
    fields: () => [{ name: "title", label: "Title", kind: "text", required: true, max: 100 }, slug, { name: "excerpt", label: "One-line summary", kind: "text", max: 200, wide: true }, { name: "body", label: "Text", kind: "textarea", rows: 18, wide: true, hint: marks }, { name: "cover", label: "Photo", kind: "image", nullable: true, wide: true }, { name: "authorName", label: "Author", kind: "text", max: 60 }, { name: "publishedAt", label: "Publish on", kind: "date", hint: "A later date keeps it hidden until then." }, { name: "isPublished", label: "Published", kind: "flag" }],
    columns: [{ label: "Author", cell: (r) => r.authorName }, { label: "Date", cell: (r) => day(r.publishedAt) }, { label: "Published", cell: (r) => yes(r.isPublished, r.publishedAt > new Date() ? "Scheduled" : "Yes", "No") }],
  },
  zones: {
    permission: "settings", title: "Delivery prices", one: "delivery zone", intro: "A district uses the first zone that lists it. The zone without districts covers the rest.", table: table(db.shippingZone), orderBy: { position: "asc" }, name: (r) => r.name,
    load: (r) => ({ ...r, districts: r.districts.split(",").filter(Boolean) }), prepare: (d) => { d.districts = d.districts.join(",") },
    fields: () => [
      { name: "name", label: "Name customers see", kind: "text", required: true, max: 60 }, { name: "eta", label: "Delivery time", kind: "text", required: true, max: 40, hint: "For example 1 to 2 days" }, { name: "fee", label: "Price", kind: "money", required: true }, { name: "freeOver", label: "Free for orders over", kind: "money", hint: "Leave empty to always charge." }, order,
      { name: "codAllowed", label: "Cash on delivery allowed", kind: "flag" }, { name: "isActive", label: "We deliver here", kind: "flag" }, { name: "districts", label: "Districts", kind: "checklist", wide: true, hint: "Tick none to cover every district that has no zone.", options: DISTRICTS.map((d) => ({ value: d, label: d })) },
    ],
    columns: [{ label: "Districts", cell: (r) => (r.districts ? r.districts.split(",").join(", ") : "Everywhere else") }, { label: "Price", num: true, cell: (r) => money(r.fee) }, { label: "Free over", num: true, cell: (r) => (r.freeOver == null ? "Never" : money(r.freeOver)) }, { label: "Time", cell: (r) => r.eta }, { label: "On", cell: (r) => yes(r.isActive, "Yes", "No") }],
  },
  "pickup-points": {
    permission: "settings", title: "Pickup points", one: "pickup point", intro: "Customers can collect here for free.", table: table(db.pickupPoint), orderBy: { name: "asc" }, name: (r) => r.name,
    fields: () => [{ name: "name", label: "Name", kind: "text", required: true, max: 60 }, { name: "address", label: "Address", kind: "text", required: true }, { name: "phone", label: "Phone", kind: "text", max: 40 }, { name: "hours", label: "Opening hours", kind: "text", max: 80 }, { name: "isActive", label: "Open for pickup", kind: "flag" }],
    columns: [{ label: "Address", cell: (r) => r.address }, { label: "Hours", cell: (r) => r.hours }, { label: "Open", cell: (r) => yes(r.isActive, "Yes", "No") }],
  },
  roles: {
    permission: "admin", title: "Staff roles", one: "role", intro: "A role decides which parts of the admin a colleague can open.", table: table(db.staffRole), orderBy: { name: "asc" }, name: (r) => r.name, include: { _count: { select: { users: true } } },
    load: (r) => ({ ...r, permissions: parseJson(r.permissions, []) }), prepare: (d) => { d.permissions = JSON.stringify(d.permissions) },
    fields: () => [{ name: "name", label: "Name", kind: "text", required: true, max: 40 }, { name: "permissions", label: "Can work with", kind: "checklist", wide: true, options: Object.entries(PERMISSIONS).map(([value, label]) => ({ value, label })) }],
    columns: [{ label: "Can work with", cell: (r) => parseJson<Permission[]>(r.permissions, []).map((p) => PERMISSIONS[p]).join("; ") }, { label: "People", num: true, cell: (r) => r._count.users }],
  },
  subscribers: {
    permission: "marketing", title: "Email list", one: "address", intro: "People who asked for news in the footer.", table: table(db.subscriber), orderBy: { createdAt: "desc" }, search: ["email"], name: (r) => r.email, canAdd: false,
    fields: () => [{ name: "email", label: "Email", kind: "email", required: true }, { name: "isActive", label: "Gets our emails", kind: "flag" }],
    columns: [{ label: "Since", cell: (r) => dayTime(r.createdAt) }, { label: "Gets emails", cell: (r) => yes(r.isActive, "Yes", "Stopped") }],
  },
}
