import { code128 } from "@/lib/barcode"

/** Has a quiet zone of 10 modules on both sides, which scanners need. */
export function Barcode({ text, className }: { text: string; className?: string }) {
  const { bars, width } = code128(text)
  if (!width) return null
  return <svg viewBox={`-10 0 ${width + 20} 40`} preserveAspectRatio="none" className={className} role="img" aria-label={`Barcode ${text}`} shapeRendering="crispEdges">{bars.map(([x, w]) => <rect key={x} x={x} width={w} height={40} />)}</svg>
}
