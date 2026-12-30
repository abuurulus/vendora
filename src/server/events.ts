import { EventEmitter } from "node:events"

/**
 * In-process live updates, delivered to browsers over Server-Sent Events.
 * Works for one app process. To run several, replace the emitter with Redis pub/sub behind the same two functions.
 */
export type LiveEvent = { type: "order" | "payment" | "message" | "stock" | "return" | "seller" | "status"; title: string; href?: string }
export type Channel = "staff" | `order:${string}` | `seller:${string}`

const store = globalThis as unknown as { __bus?: EventEmitter }
const bus = (store.__bus ??= new EventEmitter().setMaxListeners(0))

export const publish = (channel: Channel, event: LiveEvent) => void bus.emit(channel, event)

export function subscribe(channel: Channel, listener: (event: LiveEvent) => void): () => void {
  bus.on(channel, listener)
  return () => bus.off(channel, listener)
}

/** Streams a channel until the browser disconnects. */
export function eventStream(channel: Channel, signal: AbortSignal, wanted: (event: LiveEvent) => boolean = () => true): Response {
  const encoder = new TextEncoder()
  let stop = () => {}
  const body = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          stop()
        }
      }
      const off = subscribe(channel, (event) => wanted(event) && send(`data: ${JSON.stringify(event)}\n\n`))
      const beat = setInterval(() => send(": keep-alive\n\n"), 25000)
      stop = () => {
        off()
        clearInterval(beat)
        try {
          controller.close()
        } catch {}
      }
      signal.addEventListener("abort", stop)
      send("retry: 4000\n\n")
    },
    cancel: () => stop(),
  })
  return new Response(body, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  })
}
