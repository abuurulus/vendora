"use client"

import Image from "next/image"
import { useId, useState } from "react"
import { toast } from "sonner"
import type { FieldDef } from "@/lib/field-def"
import { cx } from "@/lib/format"
import { ActionForm, Check, Field, Submit, type AnyAction } from "./form"

export async function uploadPhoto(file: File): Promise<string | null> {
  const body = new FormData()
  body.append("file", file)
  const result = await fetch("/api/upload", { method: "POST", body }).then((r) => r.json()).catch(() => ({ error: "The upload did not arrive. Check your connection and try again." }))
  if (result.error) toast.error(result.error)
  return result.url ?? null
}

export function PhotoField({ name, label, value: initial, hint }: { name: string; label: string; value: string; hint?: string }) {
  const [url, setUrl] = useState(initial)
  const [busy, setBusy] = useState(false)
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <input type="hidden" name={name} value={url} />
      <div className="flex items-center gap-4">
        <span className="photo relative block size-24 shrink-0 border border-line">{url && <Image src={url} alt="" fill sizes="96px" className="object-contain p-1" />}</span>
        <div>
          <input id={id} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} className="block max-w-full text-[0.9375rem] file:btn file:btn-line file:btn-sm file:mr-3" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; setBusy(true); const next = await uploadPhoto(file); if (next) setUrl(next); setBusy(false) }} />
          <p className="hint">{busy ? "Uploading" : (hint ?? "JPG, PNG or WebP, up to 5 MB.")}</p>
          {url && <button type="button" className="link text-[0.9375rem]" onClick={() => setUrl("")}>Remove photo</button>}
        </div>
      </div>
    </div>
  )
}

/** Draws a form from field definitions. */
export function RecordForm({ action, fields, values, extra, success, goTo, saved = [], children }: {
  action: AnyAction; fields: FieldDef[]; values: Record<string, string | boolean | string[]>; extra?: Record<string, unknown>; success: string; goTo?: string
  /** Secret fields that already have a value. */
  saved?: string[]; children?: React.ReactNode
}) {
  const flags = fields.filter((f) => f.kind === "flag")
  return (
    <ActionForm action={action} extra={extra} success={success} goTo={goTo} className="max-w-3xl">
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        {fields.filter((f) => f.kind !== "flag").map((f) => {
          const wide = f.wide || f.kind === "textarea" ? "sm:col-span-2" : undefined
          const text = values[f.name] as string
          if (f.kind === "image") return <div key={f.name} className={wide}><PhotoField name={f.name} label={f.label} value={text} hint={f.hint} /></div>
          if (f.kind === "checklist") {
            const on = values[f.name] as string[]
            return (
              <fieldset key={f.name} className={wide}>
                <legend className="label">{f.label}</legend>
                {f.hint && <p className="hint mb-2">{f.hint}</p>}
                <div className={cx("grid gap-x-6 border border-line p-3", (f.options?.length ?? 0) > 20 ? "max-h-72 grid-cols-2 overflow-y-auto sm:grid-cols-3" : "sm:grid-cols-2")}>{f.options?.map((o) => <Check key={o.value} name={`${f.name}[]`} value={o.value} label={o.label} defaultChecked={on.includes(o.value)} />)}</div>
              </fieldset>
            )
          }
          const common = { name: f.name, label: f.label, hint: f.hint, required: f.required, className: wide, defaultValue: text }
          if (f.kind === "select") return <Field key={f.name} {...common} as="select" options={f.options} />
          if (f.kind === "textarea") return <Field key={f.name} {...common} as="textarea" rows={f.rows} />
          if (f.kind === "secret") return <Field key={f.name} {...common} type="password" autoComplete="new-password" hint={saved.includes(f.name) ? "Saved. Leave empty to keep it." : f.hint} />
          if (f.kind === "colour") return <Field key={f.name} {...common} type="color" />
          return <Field key={f.name} {...common} type={f.kind === "date" ? "datetime-local" : f.kind === "email" ? "email" : f.kind === "phone" ? "tel" : "text"} inputMode={f.kind === "money" || f.kind === "percent" ? "decimal" : f.kind === "number" ? "numeric" : undefined} />
        })}
      </div>
      {flags.length > 0 && <div className="mt-5">{flags.map((f) => <Check key={f.name} name={f.name} label={f.label} hint={f.hint} defaultChecked={Boolean(values[f.name])} />)}</div>}
      <div className="mt-6 flex flex-wrap items-center gap-3"><Submit>Save</Submit>{children}</div>
    </ActionForm>
  )
}
