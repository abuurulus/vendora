import type { Metadata, Viewport } from "next"
import localFont from "next/font/local"
import { Toaster } from "sonner"
import { textOn } from "@/lib/colour"
import { env } from "@/server/env"
import { getSettings } from "@/server/settings"
import "./globals.css"

// Prices, stock and carts must always be current, so nothing is rendered ahead of time.
export const dynamic = "force-dynamic"

const latin = localFont({ src: "./fonts/anek-latin.woff2", variable: "--font-latin", weight: "100 800", declarations: [{ prop: "font-stretch", value: "75% 125%" }] })

export async function generateMetadata(): Promise<Metadata> {
  const { shop } = await getSettings()
  const title = `${shop.name}: ${shop.tagline}`
  return {
    metadataBase: new URL(env.appUrl), title: { default: title, template: `%s | ${shop.name}` }, description: shop.tagline,
    openGraph: { siteName: shop.name, type: "website", locale: "en_BD" }, formatDetection: { telephone: false },
  }
}
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: (await getSettings()).shop.brandColor }
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { shop } = await getSettings()
  return (
    <html lang="en" className={latin.variable} style={{ "--brand": shop.brandColor, "--on-brand": textOn(shop.brandColor) } as React.CSSProperties}>
      <body>
        {children}
        <Toaster position="bottom-right" toastOptions={{ style: { borderRadius: 4, border: "2px solid #000", boxShadow: "none", fontFamily: "inherit", fontSize: 15, color: "#000" } }} />
      </body>
    </html>
  )
}
