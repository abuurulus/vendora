import Link from "next/link"
import { Head } from "@/components/admin"
import { RecordForm } from "@/components/record-form"
import { DISTRICTS } from "@/lib/constants"
import { inputValue, type FieldDef } from "@/lib/field-def"
import { requireSeller } from "@/server/auth"
import { db } from "@/server/db"
import { saveMyShop } from "../actions"

export const metadata = { title: "Shop details" }
const FIELDS: FieldDef[] = [
  { name: "name", label: "Shop name", kind: "text", required: true }, { name: "phone", label: "Phone", kind: "phone", required: true }, { name: "about", label: "About your shop", kind: "textarea", rows: 4 }, { name: "email", label: "Email", kind: "email" }, { name: "address", label: "Pickup address", kind: "text", required: true },
  { name: "district", label: "District", kind: "select", options: DISTRICTS.map((d) => ({ value: d, label: d })) }, { name: "payoutMethod", label: "Pay me with", kind: "select", options: [{ value: "BKASH", label: "bKash" }, { value: "NAGAD", label: "Nagad" }, { value: "BANK", label: "Bank transfer" }] },
  { name: "payoutAccount", label: "Number or bank account", kind: "text", required: true, wide: true, hint: "Check this twice. Payouts go here." }, { name: "logo", label: "Logo", kind: "image", wide: true },
]
export default async function ShopDetails() {
  const user = await requireSeller()
  const seller = await db.seller.findUniqueOrThrow({ where: { id: user.seller.id } })
  return <><Head title="Shop details" intro="Customers see the name, the logo and the text."><Link href={`/shop/${seller.slug}`} className="btn btn-line btn-sm">See your shop</Link></Head><RecordForm action={saveMyShop} fields={FIELDS} values={Object.fromEntries(FIELDS.map((f) => [f.name, inputValue(f, seller[f.name as keyof typeof seller])]))} success="Saved" /></>
}
