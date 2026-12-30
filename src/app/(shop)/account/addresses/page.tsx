import type { Metadata } from "next"
import { ActionButton, ActionForm, Check, Dialog, Field, Submit } from "@/components/form"
import { Empty } from "@/components/ui"
import { DISTRICTS } from "@/lib/constants"
import { showPhone } from "@/lib/format"
import { requireUser } from "@/server/auth"
import { db } from "@/server/db"
import { deleteAddress, saveAddress } from "../../account-actions"

export const metadata: Metadata = { title: "Addresses" }
type Address = Awaited<ReturnType<typeof db.address.findMany>>[number]
const form = (a?: Address) => (
  <ActionForm action={saveAddress} extra={{ id: a?.id }} success="Address saved" className="grid gap-4 sm:grid-cols-2">
    <Field name="label" label="Name for this address" required defaultValue={a?.label ?? "Home"} maxLength={30} className="sm:col-span-2" />
    <Field name="name" label="Receiver" required defaultValue={a?.name} autoComplete="name" />
    <Field name="phone" label="Mobile number" required type="tel" defaultValue={a ? showPhone(a.phone) : ""} autoComplete="tel" />
    <Field name="line1" label="House, road, landmark" required defaultValue={a?.line1} className="sm:col-span-2" />
    <Field name="area" label="Area or upazila" required defaultValue={a?.area} />
    <Field name="district" label="District" as="select" required defaultValue={a?.district ?? ""} options={[{ value: "", label: "Choose" }, ...DISTRICTS.map((d) => ({ value: d, label: d }))]} />
    <div className="sm:col-span-2"><Check name="isDefault" label="Use this one by default" defaultChecked={a?.isDefault} /></div>
    <Submit>Save address</Submit>
  </ActionForm>
)
export default async function AddressesPage() {
  const user = await requireUser("/account/addresses")
  const addresses = await db.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { label: "asc" }] })
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4"><h1>Addresses</h1><Dialog trigger="Add an address" title="New address" className="btn-primary btn-sm">{form()}</Dialog></div>
      {addresses.length === 0 && <Empty title="No saved addresses"><p>Save one and checkout takes a few seconds.</p></Empty>}
      <ul className="divide-y divide-line border-y border-line empty:hidden">
        {addresses.map((a) => (
          <li key={a.id} className="flex flex-wrap items-start justify-between gap-4 py-4">
            <address className="not-italic"><strong className="text-ink">{a.label}{a.isDefault && " (default)"}</strong><br />{a.name}, <span className="nums">{showPhone(a.phone)}</span><br />{a.line1}, {a.area}, {a.district}</address>
            <span className="flex gap-2"><Dialog trigger="Edit" title="Edit address">{form(a)}</Dialog><ActionButton action={deleteAddress} input={{ id: a.id }} confirm={`Delete the address “${a.label}”?`} success="Address deleted" className="btn-bad btn-sm">Delete</ActionButton></span>
          </li>
        ))}
      </ul>
    </>
  )
}
