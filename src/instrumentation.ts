/** Small jobs that keep the shop tidy. They run inside the app, so there is no cron job to set up. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.DATABASE_URL) return
  const { runMaintenance } = await import("./server/maintenance")
  const store = globalThis as unknown as { __maintenance?: NodeJS.Timeout }
  store.__maintenance ??= setInterval(() => void runMaintenance().catch((e) => console.error("[maintenance]", e)), 3 * 60_000)
  store.__maintenance.unref()
}
