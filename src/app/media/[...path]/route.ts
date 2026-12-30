import { readImage } from "@/server/media"

/** Uploaded photos. File names are random and never reused, so browsers may keep them for a year. */
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const file = await readImage((await params).path.join("/"))
  if (!file) return new Response("Not found", { status: 404 })
  return new Response(new Uint8Array(file), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable" } })
}
