import type { User } from "@prisma/client"
import { normalizePhone, showPhone } from "@/lib/format"
import { adoptGuestCart } from "./cart"
import { hashPassword, otpCode, randomToken, sha256, verifyPassword } from "./crypto"
import { endAllSessions, startSession } from "./auth"
import { db } from "./db"
import { UserError } from "./errors"
import { notify } from "./notify"
import { clientIp, rateLimit } from "./rate-limit"
import { getSettings } from "./settings"

/** Only paths on this site. "//evil.example" and "/\evil.example" are addresses of other sites. */
export const safeNext = (next?: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : null)

type Login = { email: string } | { phone: string }
const addressOf = (who: Login) => ("phone" in who ? who.phone : who.email)
export function readLogin(input: string): Login {
  const phone = normalizePhone(input)
  return phone ? { phone } : { email: input.trim().toLowerCase() }
}
const home = (role: string) => ({ ADMIN: "/admin", STAFF: "/admin", RIDER: "/rider", SELLER: "/seller" })[role] ?? "/account"

export async function signIn(userId: string, role: string, next?: string | null): Promise<{ goTo: string }> {
  await adoptGuestCart(userId)
  await startSession(userId)
  return { goTo: safeNext(next) ?? home(role) }
}

// Verified even when the account does not exist, so response times do not reveal who is registered.
let decoy: Promise<string> | undefined

export async function passwordLogin(login: string, password: string, next?: string, staffOnly = false) {
  const who = readLogin(login)
  await rateLimit(`login-ip:${await clientIp()}`, 60, 900)
  await rateLimit(`login:${addressOf(who)}`, 8, 900)
  const user = await db.user.findUnique({ where: who })
  const ok = await verifyPassword(password, user?.passwordHash ?? (await (decoy ??= hashPassword(randomToken()))))
  if (!user?.passwordHash || !ok || (staffOnly && !["ADMIN", "STAFF"].includes(user.role))) throw new UserError("That does not match any account. Check your details and try again.")
  if (user.isSuspended) throw new UserError("This account is suspended. Contact us if you think that is a mistake.")
  return signIn(user.id, user.role, next)
}

export async function register(input: { name: string; login: string; password: string; marketingOptIn: boolean; code: string; referral?: string; next?: string }) {
  await rateLimit(`register:${await clientIp()}`, 60, 3600)
  const who = readLogin(input.login)
  if (await db.user.findUnique({ where: who })) throw new UserError("There is already an account for this. Sign in instead.", { login: "Already registered. Sign in instead." })
  const referrer = input.referral ? await db.user.findUnique({ where: { referralCode: input.referral } }) : null
  const confirmed = await confirmAddress(who, input.code)
  const user = await db.user.create({ data: { name: input.name, ...who, ...("phone" in who ? { phoneVerifiedAt: confirmed } : { emailVerifiedAt: confirmed }), passwordHash: await hashPassword(input.password), marketingOptIn: input.marketingOptIn, referralCode: randomToken().slice(0, 8), referredById: referrer?.id } })
  return signIn(user.id, user.role, input.next)
}

/** Codes can only be offered when there is a way to deliver them. */
export async function canSendCodes(): Promise<boolean> {
  const { email, sms } = await getSettings()
  return email.enabled || sms.enabled || process.env.NODE_ENV !== "production"
}

type Purpose = "LOGIN" | "RESET" | "CONFIRM"
async function limitCodes(who: Login) {
  await rateLimit(`code-ip:${await clientIp()}`, 40, 3600)
  await rateLimit(`code:${addressOf(who)}`, 4, 900)
}
async function issueCode(who: Login, purpose: Purpose): Promise<boolean> {
  const [target, code] = [addressOf(who), otpCode()]
  await db.verificationCode.deleteMany({ where: { target, purpose } })
  await db.verificationCode.create({ data: { target, purpose, codeHash: sha256(`${target}:${code}`), expiresAt: new Date(Date.now() + 600_000) } })
  const sent = await notify(who, "code", { code })
  if (!sent && process.env.NODE_ENV !== "production") console.info(`[dev] ${purpose} code for ${target}: ${code}`)
  return sent
}
const wrongCode = (purpose: Purpose) => {
  const what = `That code is wrong or has expired. ${purpose === "CONFIRM" ? "Leave it empty and try again to get a new one." : "Ask for a new one."}`
  return new UserError(what, { code: what })
}
async function checkCode(who: Login, purpose: Purpose, code: string): Promise<void> {
  const target = addressOf(who)
  const row = await db.verificationCode.findFirst({ where: { target, purpose, consumedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } })
  if (!row) throw wrongCode(purpose)
  // Counting first means parallel guesses cannot get more than five tries.
  const counted = await db.verificationCode.updateMany({ where: { id: row.id, attempts: { lt: 5 }, consumedAt: null }, data: { attempts: { increment: 1 } } })
  if (!counted.count || row.codeHash !== sha256(`${target}:${code.trim()}`)) throw wrongCode(purpose)
  const claimed = await db.verificationCode.updateMany({ where: { id: row.id, consumedAt: null }, data: { consumedAt: new Date() } })
  if (!claimed.count) throw wrongCode(purpose)
}

/**
 * Asks for proof that a new address belongs to the person typing it: the first call sends a code, the next one checks it.
 * Returns when it was confirmed, or null if the shop has no working way to send a code there.
 */
export async function confirmAddress(who: Login, code: string): Promise<Date | null> {
  const { email, sms } = await getSettings()
  if (!("phone" in who ? sms : email).enabled) return null
  if (!code) {
    await limitCodes(who)
    if (!(await issueCode(who, "CONFIRM"))) return null
    const ask = `We sent a code to ${"phone" in who ? showPhone(who.phone) : who.email}. Enter it to finish.`
    throw new UserError(ask, { code: ask })
  }
  await checkCode(who, "CONFIRM", code)
  return new Date()
}

/** Somebody typed this address into an account whose other address was proven. It opens nothing. */
export const isOnlyClaimed = (user: User, who: Login): boolean =>
  "phone" in who ? !user.phoneVerifiedAt && Boolean(user.emailVerifiedAt) : !user.emailVerifiedAt && Boolean(user.phoneVerifiedAt)

/**
 * Marks an address as proven. The first time, every other way into the account is closed,
 * because until then anybody could have opened an account in somebody else's name.
 */
export async function claimAccount(user: User, who: Login, googleId?: string): Promise<User> {
  const phone = "phone" in who
  if (phone ? user.phoneVerifiedAt : user.emailVerifiedAt) return googleId ? db.user.update({ where: { id: user.id }, data: { googleId } }) : user
  await endAllSessions(user.id)
  return db.user.update({
    where: { id: user.id },
    data: { passwordHash: null, googleId: googleId ?? null, ...(phone ? { phoneVerifiedAt: new Date(), email: null, emailVerifiedAt: null } : { emailVerifiedAt: new Date(), phone: null, phoneVerifiedAt: null }) },
  })
}

export async function sendCode(login: string, purpose: "LOGIN" | "RESET"): Promise<void> {
  const who = readLogin(login)
  await limitCodes(who)
  const user = await db.user.findUnique({ where: who })
  if (!user || user.isSuspended || isOnlyClaimed(user, who)) return // same answer either way, so nobody can test who has an account
  await issueCode(who, purpose)
}
async function redeemCode(login: string, purpose: "LOGIN" | "RESET", code: string) {
  const who = readLogin(login)
  await checkCode(who, purpose, code)
  const user = await db.user.findUnique({ where: who })
  if (!user || user.isSuspended || isOnlyClaimed(user, who)) throw wrongCode(purpose)
  return claimAccount(user, who)
}

export async function codeLogin(login: string, code: string, next?: string) {
  const user = await redeemCode(login, "LOGIN", code)
  return signIn(user.id, user.role, next)
}
export async function resetPassword(login: string, code: string, password: string) {
  const user = await redeemCode(login, "RESET", code)
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } })
  await endAllSessions(user.id)
  return signIn(user.id, user.role)
}

/** For changes that would let somebody at an unlocked screen take the account over. */
export async function askPassword(user: { id: string; passwordHash: string | null }, password: string): Promise<void> {
  if (!user.passwordHash) return
  await rateLimit(`password:${user.id}`, 8, 900)
  if (!(await verifyPassword(password, user.passwordHash))) throw new UserError("Your current password is not right.", { current: password ? "Not right" : "Enter your current password" })
}
