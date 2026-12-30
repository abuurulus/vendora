"use client"

import { createContext, useContext, useEffect, useId, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { cx } from "@/lib/format"

type Outcome = { ok: true; data: unknown } | { ok: false; error: string; fields?: Record<string, string> }
/** Server actions take typed input; the server checks it, so the form may send whatever was typed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyAction = (raw: any) => Promise<Outcome>

/** For .catch(): without it a lost connection takes the whole page down. */
export const lost = (): { ok: false; error: string; fields?: Record<string, string> } => ({ ok: false, error: "The connection was lost. Check your internet and try again." })

const CloseDialog = createContext<(() => void) | null>(null)
const FormState = createContext<{ pending: boolean; errors: Record<string, string> }>({ pending: false, errors: {} })

/** Text, numbers and dates arrive as strings, single checkboxes as true/false, and names ending in [] as lists. */
function read(form: HTMLFormElement): Record<string, unknown> {
  const data = new FormData(form)
  const out: Record<string, unknown> = {}
  for (const el of Array.from(form.elements)) if (el instanceof HTMLInputElement && el.type === "checkbox" && el.name && !el.name.endsWith("[]")) out[el.name] = el.checked
  for (const name of new Set(data.keys())) {
    if (name in out) continue
    if (name.endsWith("[]")) out[name.slice(0, -2)] = data.getAll(name)
    else out[name] = data.get(name)
  }
  return out
}

export function ActionForm({ action, children, className, extra, success, goTo, resetOnSuccess, confirm: question, onDone, keepOpen }: {
  action: AnyAction; children: React.ReactNode; className?: string
  /** Fixed values sent along with the fields. */
  extra?: Record<string, unknown>
  success?: string
  /** Where to go afterwards. Leave out to stay and refresh the page's data. */
  goTo?: string
  resetOnSuccess?: boolean; confirm?: string; onDone?: (data: unknown) => void
  /** Inside a dialog: stay open after success. */
  keepOpen?: boolean
}) {
  const [pending, start] = useTransition()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState("")
  const router = useRouter()
  const ref = useRef<HTMLFormElement>(null)
  const closeDialog = useContext(CloseDialog)

  // Wide forms have their button far from the message, so bring the reason on screen.
  useEffect(() => {
    const field = ref.current?.querySelector<HTMLElement>("[aria-invalid=true]")
    if (field) field.focus()
    else if (problem) ref.current?.querySelector(":scope > [role=alert]")?.scrollIntoView({ block: "nearest" })
  }, [errors, problem])

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (question && !window.confirm(question)) return
    const form = event.currentTarget
    const values = { ...read(form), ...extra }
    start(async () => {
      const result = await action(values).catch(lost)
      setErrors(result.ok ? {} : (result.fields ?? {}))
      // When the message already sits next to its field, repeating it at the bottom only adds noise.
      const beside = result.ok ? [] : Object.keys(result.fields ?? {}).map((name) => form.elements.namedItem(name)).filter(Boolean)
      const asks = beside.some((el) => el instanceof HTMLInputElement && el.type === "hidden") // see AskedField
      setProblem(result.ok || asks ? "" : beside.length ? "Check the field marked in red." : result.error)
      if (!result.ok) return
      const said = (result.data as { message?: string } | null)?.message ?? success
      if (said) toast.success(said)
      if (resetOnSuccess) form.reset()
      onDone?.(result.data)
      if (!keepOpen) closeDialog?.()
      const next = goTo ?? (result.data as { goTo?: string } | null)?.goTo
      if (next?.startsWith("http")) window.location.assign(next)
      else if (next) router.push(next)
      router.refresh()
    })
  }

  return (
    <form ref={ref} onSubmit={submit} className={className} noValidate>
      <FormState value={{ pending, errors }}>
        {children}
        {problem && <p role="alert" className="error scroll-my-24">{problem}</p>}
      </FormState>
    </form>
  )
}

export type FieldProps = {
  name: string; label: string; hint?: React.ReactNode; required?: boolean; className?: string; hideLabel?: boolean
  as?: "input" | "textarea" | "select"
  options?: readonly (string | { value: string; label: string })[]
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name" | "className"> & { rows?: number }

export function Field({ name, label, hint, required, className, hideLabel, as = "input", options = [], rows, ...rest }: FieldProps) {
  const { errors } = useContext(FormState)
  const id = useId()
  const error = errors[name]
  const shared = { id, name, required, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? `${id}-note` : undefined, className: "input" }
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "label"}>{label}{!required && !hideLabel && as !== "select" && <span className="font-normal text-muted"> (optional)</span>}</label>
      {as === "textarea" && <textarea {...shared} rows={rows ?? 4} {...(rest as React.TextareaHTMLAttributes<HTMLTextAreaElement>)} />}
      {as === "select" && (
        <select {...shared} {...(rest as React.SelectHTMLAttributes<HTMLSelectElement>)}>
          {options.map((o) => (typeof o === "string" ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}
        </select>
      )}
      {as === "input" && <input {...shared} {...rest} />}
      {error ? <p id={`${id}-note`} className="error">{error}</p> : hint ? <p id={`${id}-note`} className="hint">{hint}</p> : null}
    </div>
  )
}

/** Stays out of sight until the server asks for it, for example for the code it has just sent. */
export function AskedField(props: FieldProps) {
  const { errors, pending } = useContext(FormState)
  const [question, setQuestion] = useState("")
  const error = errors[props.name]
  if (error && !question) setQuestion(error)
  if (!question) return <input type="hidden" name={props.name} value="" />
  // The first message is a question, not a mistake, so it does not look like one.
  return <FormState value={{ pending, errors: error === question ? {} : errors }}><Field {...props} hint={question} autoFocus /></FormState>
}
/** Proof that a new address belongs to the person typing it. */
export const CodeField = () => <AskedField name="code" label="6-digit code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} />

export function Check({ name, label, hint, defaultChecked, value, onChange }: { name: string; label: React.ReactNode; hint?: string; defaultChecked?: boolean; value?: string; onChange?: (checked: boolean) => void }) {
  return (
    <label className="flex items-start gap-2.5 py-1">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} onChange={(e) => onChange?.(e.target.checked)} className="mt-0.5" />
      <span>{label}{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
    </label>
  )
}

export function Submit({ children, className = "btn-primary", busy = "Saving", ...rest }: { children: React.ReactNode; className?: string; busy?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { pending } = useContext(FormState)
  return <button type="submit" {...rest} className={cx("btn", className)} disabled={pending || rest.disabled}>{pending ? busy : children}</button>
}

/** One button that runs one action, for things like "Approve" or "Remove". */
export function ActionButton({ action, input = {}, children, className = "btn-line btn-sm", success, confirm: question, goTo, label }: {
  action: AnyAction; input?: Record<string, unknown>; children: React.ReactNode; className?: string; success?: string; confirm?: string; goTo?: string; label?: string
}) {
  const [pending, start] = useTransition()
  const router = useRouter()
  const run = () => {
    if (question && !window.confirm(question)) return
    start(async () => {
      const result = await action(input).catch(lost)
      if (!result.ok) return void toast.error(result.error)
      if (success) toast.success(success)
      const next = goTo ?? (result.data as { goTo?: string } | null)?.goTo
      if (next?.startsWith("http")) window.location.assign(next)
      else if (next) router.push(next)
      router.refresh()
    })
  }
  return <button type="button" onClick={run} disabled={pending} aria-label={label} className={className.startsWith("link") ? className : cx("btn", className)}>{children}</button>
}

/** A button that opens a native dialog. A form inside closes it when it succeeds. */
export function Dialog({ trigger, title, children, className = "btn-line btn-sm" }: { trigger: React.ReactNode; title: string; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const id = useId()
  const close = () => ref.current?.close()
  // Only a press on the backdrop closes it. A click on the padding, or a text selection that ends outside, must not lose what was typed.
  const pressed = (e: React.MouseEvent<HTMLDialogElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    if (e.target === e.currentTarget && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)) close()
  }
  // The browser would focus "Close". People open this to fill something in.
  useEffect(() => { if (open) ref.current?.querySelector<HTMLElement>("input:not([type=hidden]):not(:disabled), select, textarea")?.focus() }, [open])
  return (
    <>
      <button type="button" className={cx("btn", className)} onClick={() => { setOpen(true); ref.current?.showModal() }}>{trigger}</button>
      <dialog ref={ref} className="sheet" aria-labelledby={id} onClose={() => setOpen(false)} onMouseDown={pressed}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={id}>{title}</h2>
          <button type="button" className="link" onClick={close}>Close</button>
        </div>
        {open && <CloseDialog value={close}>{children}</CloseDialog>}
      </dialog>
    </>
  )
}
