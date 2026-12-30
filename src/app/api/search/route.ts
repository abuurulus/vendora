import type { NextRequest } from "next/server"
import { cards } from "@/server/catalog"

/** Suggestions under the search box. */
export async function GET(request: NextRequest) {
  const words = (request.nextUrl.searchParams.get("q") ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5)
  if (words.join("").length < 2) return Response.json([])
  const found = await cards({ AND: words.map((w) => ({ OR: [{ name: { contains: w } }, { sku: { contains: w } }, { brand: { is: { name: { contains: w } } } }] })) }, [{ soldCount: "desc" }], 6)
  return Response.json(found.map(({ name, slug, image, price }) => ({ name, slug, image, price })))
}
