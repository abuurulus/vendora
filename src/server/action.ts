import { unstable_rethrow } from "next/navigation"
import { Prisma } from "@prisma/client"
import { z } from "zod"
import { can, currentUser, isStaff, type Needs, type SessionUser } from "./auth"
import { db } from "./db"
import { UserError } from "./errors"

export type Result<T = unknown> = { ok: true; data: T } | { ok: false; error: string; fields?: Record<string, string> }
type Access = "user" | "seller" | "rider" | "staff" | Needs

function allowed(user: SessionUser, access: Access): boolean {
  if (access === "user") return true
  if (access === "seller") return user.seller?.status === "ACTIVE"
  if (access === "rider") return user.role === "RIDER"
  if (access === "staff") return isStaff(user)
  return can(user, access)
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) out[issue.path.join(".") || "form"] ??= issue.message
  return out
}

async function guarded<S extends z.ZodType, T>(schema: S, raw: unknown, run: (input: z.output<S>) => Promise<T>): Promise<Result<T>> {
  try {
    const parsed = schema.safeParse(raw)
    if (!parsed.success) {
      const fields = fieldErrors(parsed.error)
      return { ok: false, error: Object.values(fields)[0] ?? "Check the form and try again.", fields }
    }
    return { ok: true, data: await run(parsed.data) }
  } catch (error) {
    unstable_rethrow(error) // redirects and not-found are control flow, not failures
    if (error instanceof UserError) return { ok: false, error: error.message, fields: error.fields }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        const field = String((error.meta?.target as string[] | undefined)?.[0] ?? "value")
        return { ok: false, error: `That ${field} is already in use.`, fields: { [field]: "Already in use" } }
      }
      if (error.code === "P2003") return { ok: false, error: "This is still used elsewhere, so it cannot be deleted." }
      if (error.code === "P2025") return { ok: false, error: "This item no longer exists. Reload the page." }
    }
    console.error("[action]", error)
    return { ok: false, error: "Something went wrong on our side. Try again in a moment." }
  }
}

/** A server action anyone may call. Rate-limit inside the handler. */
export function publicAction<S extends z.ZodType, T>(schema: S, run: (input: z.output<S>, user: SessionUser | null) => Promise<T>) {
  return async (raw: z.input<S>): Promise<Result<T>> => guarded(schema, raw, async (input) => run(input, await currentUser()))
}

/** A server action that checks who is calling before it even looks at the input. */
export function action<S extends z.ZodType, T>(access: Access, schema: S, run: (input: z.output<S>, user: SessionUser) => Promise<T>) {
  return async (raw: z.input<S>): Promise<Result<T>> => {
    const user = await currentUser()
    if (!user) return { ok: false, error: "Your session has ended. Sign in again." }
    if (!allowed(user, access)) return { ok: false, error: "Your account does not have access to do this." }
    return guarded(schema, raw, (input) => run(input, user))
  }
}

export async function audit(user: SessionUser, action: string, entity: string, entityId: string | null, summary: string): Promise<void> {
  await db.auditLog.create({ data: { actorId: user.id, actorName: user.name, action, entity, entityId, summary: summary.slice(0, 500) } })
}
