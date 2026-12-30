"use client"

import Image from "next/image"
import { useState, ViewTransition } from "react"
import { cx } from "@/lib/format"

export function Gallery({ id, images, name }: { id: string; images: string[]; name: string }) {
  const [at, setAt] = useState(0)
  if (!images.length) return <div className="photo grid aspect-square place-items-center text-muted">No photo yet</div>
  return (
    <div className="lg:sticky lg:top-[calc(var(--bar)+1.5rem)] lg:self-start">
      <ViewTransition name={`photo-${id}`} share="morph" default="none">
        <div
          className="photo zoom relative aspect-square"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            e.currentTarget.style.setProperty("--x", `${((e.clientX - box.left) / box.width) * 100}%`)
            e.currentTarget.style.setProperty("--y", `${((e.clientY - box.top) / box.height) * 100}%`)
          }}
        >
          <Image key={images[at]} src={images[at]} alt={name} fill preload sizes="(min-width: 1024px) 700px, 100vw" className="object-contain p-[6%]" />
        </div>
      </ViewTransition>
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
