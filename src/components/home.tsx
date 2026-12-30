"use client"

import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react"
import { addKit } from "@/app/(shop)/actions"
import { cx } from "@/lib/format"
import { useCartAction } from "./shop"

export type Slide = { id: string; title: string; body: string; cta: string; href: string; image: string; tone: string; align: string }

/** The big pictures. The line above each name is the clock: when it is full, the next picture comes. */
export function Hero({ slides }: { slides: Slide[] }) {
  const [{ at, was, back }, setAt] = useState({ at: 0, was: -1, back: false })
  const [paused, setPaused] = useState(false)
  const pressedAt = useRef(0)
  const many = slides.length > 1
  const show = (next: number, back = next < at) => next !== at && setAt({ at: (next + slides.length) % slides.length, was: at, back })
  return (
    <section
      aria-roledescription="carousel" aria-label="Highlights" className="hero" data-moved={was >= 0 || undefined} data-back={back || undefined} data-paused={paused || undefined}
      onPointerDown={(e) => { pressedAt.current = e.clientX }}
      onPointerUp={(e) => { const moved = e.clientX - pressedAt.current; if (many && e.pointerType === "touch" && Math.abs(moved) > 50) show(moved < 0 ? at + 1 : at - 1, moved > 0) }}
    >
      <div className="hero-slides">
        {slides.map((s, i) => (
          <div key={s.id} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${slides.length}`} inert={i !== at} data-state={i === at ? "on" : i === was ? "was" : "off"} data-tone={s.tone} data-align={s.align} className="hero-slide">
            <div className="hero-photo"><Image src={s.image} alt="" fill sizes="100vw" preload={i === 0} draggable={false} /></div>
            <div className="wrap hero-copy">
              <div>
                <p className="hero-title"><span>{s.title}</span></p>
                <div className="hero-more">{s.body && <p>{s.body}</p>}{s.cta && <Link href={s.href} className={cx("btn btn-lg", s.tone === "light" ? "btn-buy" : "btn-primary")}>{s.cta}</Link>}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
      {many && (
        <div className="wrap hero-tabs">
          <button type="button" className="grid size-11 shrink-0 place-items-center" aria-label={paused ? "Play the pictures" : "Pause the pictures"} onClick={() => setPaused(!paused)}>{paused ? <Play size={18} aria-hidden /> : <Pause size={18} aria-hidden />}</button>
          {slides.map((s, i) => (
            <button key={s.id} type="button" aria-current={i === at} onClick={() => show(i)} className="hero-tab">
              <span className="hero-track">{i === at && <span key={at} className="hero-fill" onAnimationEnd={() => show(at + 1, false)} />}</span>
              <span className="max-sm:sr-only">{s.title}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

const everySecond = (tick: () => void) => {
  const timer = setInterval(tick, 1000)
  return () => clearInterval(timer)
}
export function Countdown({ until }: { until: number }) {
  const now = useSyncExternalStore(everySecond, () => Math.floor(Date.now() / 1000), () => 0)
  const left = now ? Math.max(0, Math.floor(until / 1000) - now) : 0
  const router = useRouter(), over = now > 0 && left === 0
  useEffect(() => { if (over) router.refresh() }, [over, router])
  const parts = [["days", Math.floor(left / 86400)], ["hours", Math.floor(left / 3600) % 24], ["min", Math.floor(left / 60) % 60], ["sec", left % 60]] as const
  return (
    <div aria-hidden className="countdown" style={{ visibility: now ? undefined : "hidden" }}>
      {parts.map(([label, n]) => <span key={label}><span className="countdown-box"><b key={n}>{String(n).padStart(2, "0")}</b></span>{label}</span>)}
    </div>
  )
}

/** A row that moves sideways. Fingers and trackpads scroll it, the buttons are for everyone else. */
export function Rail({ head, label, children }: { head: React.ReactNode; label: string; children: React.ReactNode }) {
  const row = useRef<HTMLUListElement>(null)
  const [edge, setEdge] = useState({ start: true, end: true })
  const look = () => row.current && setEdge({ start: row.current.scrollLeft < 8, end: row.current.scrollLeft + row.current.clientWidth > row.current.scrollWidth - 8 })
  useEffect(() => {
    const size = new ResizeObserver(look)
    size.observe(row.current!)
    return () => size.disconnect()
  }, [])
  const go = (way: number) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.85, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  const button = "grid size-11 place-items-center border border-ink bg-white text-ink transition-colors hover:bg-ink hover:text-white disabled:border-line disabled:bg-transparent disabled:text-edge"
  return (
    <div className="min-w-0">
      <div className="mb-6 flex items-end justify-between gap-6">
        {head}
        {!(edge.start && edge.end) && (
          <div className="flex shrink-0 gap-2 max-sm:hidden">
            <button type="button" className={button} disabled={edge.start} aria-label={`${label}: back`} onClick={() => go(-1)}><ChevronLeft size={20} aria-hidden /></button>
            <button type="button" className={button} disabled={edge.end} aria-label={`${label}: more`} onClick={() => go(1)}><ChevronRight size={20} aria-hidden /></button>
          </div>
        )}
      </div>
      <ul ref={row} aria-label={label} tabIndex={0} onScroll={look} className="rail">{children}</ul>
    </div>
  )
}

export function AddKit({ bannerId, label }: { bannerId: string; label: string }) {
  const { pending, run } = useCartAction()
  return <button type="button" className="btn btn-buy btn-lg w-full" disabled={pending} onClick={() => run(() => addKit({ bannerId }))}>{pending ? "Adding" : label}</button>
}
