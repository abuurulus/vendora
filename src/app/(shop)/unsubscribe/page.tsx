import type { Metadata } from "next"
import { ActionButton } from "@/components/form"
import { unsubscribe } from "../actions"

export const metadata: Metadata = { title: "Stop emails", robots: { index: false } }
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams
  return <div className="wrap max-w-lg! pt-8"><h1>Stop our emails?</h1><p className="mt-2 mb-6">You will still get messages about your orders.</p><ActionButton action={unsubscribe} input={{ token }} success="Done. You will get no more offers." goTo="/" className="btn-primary">Stop the emails</ActionButton></div>
}
