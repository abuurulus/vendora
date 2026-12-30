import type { MetadataRoute } from "next"
import { env } from "@/server/env"

export const dynamic = "force-dynamic"
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/seller", "/rider", "/account", "/cart", "/checkout", "/order/", "/pay/", "/api/", "/search"] }, sitemap: `${env.appUrl}/sitemap.xml` }
}
