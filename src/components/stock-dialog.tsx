"use client"

import { ActionForm, Dialog, Field, Submit, type AnyAction } from "./form"

/** One place to add a delivery, write off damage or enter a shelf count. */
export function StockDialog({ action, productId, name, options }: { action: AnyAction; productId: string; name: string; options: { id: string; name: string; stock: number }[] }) {
  return (
    <Dialog trigger="Change stock" title={name}>
      <ActionForm action={action} extra={{ productId }} className="space-y-4">
        {options.length > 0 && <Field as="select" name="variantId" label="Option" options={options.map((o) => ({ value: o.id, label: `${o.name}, ${o.stock} in stock` }))} />}
        <Field as="select" name="how" label="What happened" options={[{ value: "ADD", label: "New stock arrived" }, { value: "REMOVE", label: "Damaged, lost or used" }, { value: "COUNT", label: "I counted the shelf" }]} />
        <Field name="qty" label="How many" required inputMode="numeric" hint="After a count, enter the number on the shelf." /><Field name="note" label="Note" placeholder="Supplier, invoice number or reason" /><Submit>Save</Submit>
      </ActionForm>
    </Dialog>
  )
}
