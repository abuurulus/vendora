"use client"

import Image from "next/image"
import { useState } from "react"
import { cx } from "@/lib/format"

export function Gallery({ images, name }: { images: string[]; name: string }) {
  const [at, setAt] = useState(0)
  if (!images.length) return <div className="photo grid aspect-square place-items-center text-muted">No photo yet</div>
  return (
    <div>
      <div className="photo relative aspect-square"><Image key={images[at]} src={images[at]} alt={name} fill preload sizes="(min-width: 1024px) 560px, 94vw" className="object-contain p-[6%]" /></div>
      {images.length > 1 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {images.map((src, i) => (
            <li key={src}><button type="button" onClick={() => setAt(i)} aria-label={`Photo ${i + 1} of ${images.length}`} aria-current={i === at} className={cx("photo relative block size-18 border-2", i === at ? "border-ink" : "border-transparent hover:border-edge")}><Image src={src} alt="" fill sizes="72px" className="object-contain p-1" /></button></li>
          ))}
        </ul>
      )}
    </div>
  )
}
