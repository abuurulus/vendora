import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto"
import { env } from "./env"

const key = (purpose: string) => Buffer.from(hkdfSync("sha256", env.secret, "vendora", purpose, 32))
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b)

export const randomToken = () => randomBytes(32).toString("base64url")
export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex")
export const otpCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0")

/** Readable code without 0/O or 1/I, for example K7WQ-3MXD. */
export function shortCode(groups = 2): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
  return Array.from({ length: groups }, () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join("")).join("-")
}

const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, out) => (err ? reject(err) : resolve(out))),
  )

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString("base64")}$${(await derive(password, salt)).toString("base64")}`
}

const DUMMY = `scrypt$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(32).toString("base64")}`

/** Takes the same time whether or not the account exists, so sign-in cannot be used to look up customers. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [, salt, hash] = (stored ?? DUMMY).split("$")
  const ok = same(await derive(password, Buffer.from(salt, "base64")), Buffer.from(hash, "base64"))
  return ok && Boolean(stored)
}

export const sign = (purpose: string, value: string) => createHmac("sha256", key(`sign:${purpose}`)).update(value).digest("base64url").slice(0, 32)
export const verifySignature = (purpose: string, value: string, signature: string | null | undefined) =>
  Boolean(signature) && same(Buffer.from(sign(purpose, value)), Buffer.from(signature!))

export function encrypt(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key("settings"), iv)
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return `enc:${Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64")}`
}

export function decrypt(stored: string): string {
  if (!stored.startsWith("enc:")) return stored
  try {
    const raw = Buffer.from(stored.slice(4), "base64")
    const decipher = createDecipheriv("aes-256-gcm", key("settings"), raw.subarray(0, 12))
    decipher.setAuthTag(raw.subarray(12, 28))
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")
  } catch {
    console.error("A saved credential could not be decrypted. Was APP_SECRET changed?")
    return ""
  }
}
