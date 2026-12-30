import type { Metadata } from "next"
import { ActionForm, Field, Submit } from "@/components/form"
import { trackOrder } from "../actions"

export const metadata: Metadata = { title: "Track an order" }
export default function TrackPage() {
  return (
    <div className="wrap max-w-xl! pt-8">
      <h1>Track an order</h1>
      <p className="mt-2">The order number is in your confirmation message and starts with VD.</p>
      <ActionForm action={trackOrder} className="mt-6 space-y-4">
        <Field name="code" label="Order number" required placeholder="VD-XXXXXX" autoCapitalize="characters" autoComplete="off" />
        <Field name="phone" label="Mobile number used for the order" required type="tel" autoComplete="tel" />
        <Submit busy="Looking">Show my order</Submit>
      </ActionForm>
    </div>
  )
}
