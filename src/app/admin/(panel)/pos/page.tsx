import { Head } from "@/components/admin"
import { requireStaff } from "@/server/auth"
import { getSettings } from "@/server/settings"
import { Counter } from "./counter"

export const metadata = { title: "Counter sale" }
export default async function Pos() {
  await requireStaff("orders")
  const { tax } = await getSettings()
  return <><Head title="Counter sale" intro="Scan a barcode or type a name. Stock goes down as soon as the sale is saved." /><Counter vatOnTop={tax.enabled && !tax.inclusive ? tax.rateBps : 0} /></>
}
