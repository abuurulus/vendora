import path from "node:path"

/** Read lazily so `next build` works before a shop has been configured. */
export const env = {
  get secret(): string {
    const value = process.env.APP_SECRET ?? ""
    if (value.length < 32) throw new Error("APP_SECRET is missing or shorter than 32 characters. Run `npm run setup`.")
    return value
  },
  get appUrl(): string {
    return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "")
  },
  get uploadDir(): string {
    return path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.UPLOAD_DIR ?? "./storage/uploads")
  },
  get testPayments(): boolean {
    return process.env.PAYMENTS_TEST_MODE === "1"
  },
}
