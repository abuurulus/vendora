import type { Metadata } from "next"
import { ActionForm, Field, Submit } from "@/components/form"
import { showPhone } from "@/lib/format"
import { currentUser } from "@/server/auth"
import { getSettings } from "@/server/settings"
import { sendMessage } from "../actions"

export const metadata: Metadata = { title: "Contact us" }
export default async function ContactPage({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const [{ shop }, user, { order }] = await Promise.all([getSettings(), currentUser(), searchParams])
  const code = order?.replace(/[^\w-]/g, "").slice(0, 30)
  return (
    <div className="wrap grid gap-10 pt-8 lg:grid-cols-[1.4fr_1fr]">
      <div>
        <h1>Contact us</h1>
        <p className="mt-2 max-w-[55ch]">Ask about a product, a larger quantity or an order. We answer during opening hours.</p>
        <ActionForm action={sendMessage} extra={{ orderCode: code ?? "" }} success="Sent. We will get back to you soon." resetOnSuccess className="mt-6 max-w-xl space-y-4">
          <div className="grid gap-4 sm:grid-cols-2"><Field name="name" label="Your name" required autoComplete="name" defaultValue={user?.name} /><Field name="contact" label="Email or mobile number" required defaultValue={user?.email ?? (user?.phone ? showPhone(user.phone) : "")} /></div>
          <Field name="subject" label="Subject" required maxLength={120} defaultValue={code ? `Order ${code}` : ""} />
          <Field name="body" label="Message" as="textarea" rows={6} required maxLength={3000} />
          <Submit busy="Sending">Send message</Submit>
        </ActionForm>
      </div>
      <aside className="h-fit bg-panel p-6">
        <h2 className="text-xl">Shop</h2>
        <address className="mt-3 space-y-2 not-italic">
          {shop.address && <p>{shop.address}</p>}{shop.hours && <p>{shop.hours}</p>}
          {shop.supportPhone && <p>Phone <a className="link nums" href={`tel:${shop.supportPhone.replace(/[^\d+]/g, "")}`}>{shop.supportPhone}</a></p>}
          {shop.supportEmail && <p>Email <a className="link" href={`mailto:${shop.supportEmail}`}>{shop.supportEmail}</a></p>}
        </address>
        {shop.whatsappNumber && <a href={`https://wa.me/${shop.whatsappNumber}${code ? `?text=${encodeURIComponent(`Hello, I have a question about order ${code}.`)}` : ""}`} rel="noopener" className="btn btn-line mt-5">Message us on WhatsApp</a>}
      </aside>
    </div>
  )
}
