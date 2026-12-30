/**
 * A parts list the owner types into a banner, one product per line: "HCSR04 x2 @15,36".
 * The product's code, then how many (one if left out), then where it is in the photo, in percent from the left and the top.
 */
export function parseKit(text: string) {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.match(/^(\S+)(?:\s+x(\d{1,3}))?(?:\s+@(\d{1,3}),(\d{1,3}))?$/i)
    return { line, sku: m?.[1] ?? null, qty: Math.max(1, Number(m?.[2] ?? 1)), spot: m?.[3] ? { x: Math.min(100, Number(m[3])), y: Math.min(100, Number(m[4])) } : null }
  })
}
