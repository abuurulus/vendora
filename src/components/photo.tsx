import Image from "next/image"
import { cx } from "@/lib/format"

/** A product on a plain background: always whole, never cut off. */
export function Photo({ src, alt = "", sizes, className, eager }: { src: string | null; alt?: string; sizes: string; className?: string; eager?: boolean }) {
  return (
    <span className={cx("photo relative block", className)}>
      {src ? <Image src={src} alt={alt} fill sizes={sizes} preload={eager} className="object-contain p-[7%]" /> : <span className="absolute inset-0 grid place-items-center text-sm text-muted">No photo</span>}
    </span>
  )
}

/** A photograph of a scene: it fills its place, and the edges may be cut off. */
export function Scene({ src, alt = "", sizes, className }: { src: string | null; alt?: string; sizes: string; className?: string }) {
  return <span className={cx("scene", className)}>{src && <Image src={src} alt={alt} fill sizes={sizes} className="object-cover" />}</span>
}
