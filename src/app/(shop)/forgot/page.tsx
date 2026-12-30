import type { Metadata } from "next"
import { Forgot } from "../sign-in"

export const metadata: Metadata = { title: "New password", robots: { index: false } }
export default function ForgotPage() {
  return <div className="wrap max-w-lg! pt-8"><h1>Set a new password</h1><p className="mt-2">We send you a code to make sure it is you.</p><div className="mt-6"><Forgot /></div></div>
}
