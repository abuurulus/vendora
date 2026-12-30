import type { NextConfig } from "next"

const csp = [
  "default-src 'self'",
  // Next injects small inline bootstrap scripts; eval is only needed by the dev overlay.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  // Checkout hands the browser over to the payment page with a redirect.
  "form-action 'self' https://*.sslcommerz.com https://*.bka.sh",
  "object-src 'none'",
].join("; ")

const config: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  // The development server would otherwise print what people type into forms, passwords included.
  logging: { serverFunctions: false },
  images: {
    formats: ["image/webp"],
    localPatterns: [{ pathname: "/demo/**" }, { pathname: "/photos/**" }, { pathname: "/media/**" }],
    deviceSizes: [360, 640, 828, 1200, 1920],
    imageSizes: [64, 96, 160, 240, 320],
  },
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
      ...["/admin/:path*", "/seller/:path*", "/rider/:path*", "/account/:path*"].map((source) => ({
        source,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ]
  },
}

export default config
