"use client"

import Image from "next/image"
import { useState } from "react"
import { cx } from "@/lib/format"
import { ActionForm, Check, Field, Submit, type AnyAction } from "./form"
import { uploadPhoto } from "./record-form"

type Choice = { value: string; label: string }
export type ProductValues = {
  id: string | null; name: string; slug: string; sku: string; summary: string; description: string; categoryId: string; brandId: string; status: string; price: string; compareAtPrice: string; costPrice: string
  stock: string; lowStockAt: string; minQty: string; unit: string; warrantyMonths: string; isFeatured: boolean; metaTitle: string; metaDescription: string
  images: string[]; specs: { label: string; value: string }[]; variants: { id: string; name: string; sku: string; price: string; costPrice: string; stock: string }[]; tiers: { minQty: string; price: string }[]
}
type Row = Record<string, string>

/** A small table of text boxes with "add" and "remove", used for specifications, options and bulk prices. */
function Rows<T extends Row>({ title, hint, rows, setRows, blank, columns, add }: { title: string; hint?: string; rows: T[]; setRows: (rows: T[]) => void; blank: T; add: string; columns: { name: keyof T & string; label: string; numeric?: boolean; width?: string; locked?: (row: T) => boolean }[] }) {
  return (
    <fieldset className="border-t border-line pt-5">
      <legend className="float-left mb-1 w-full text-lg font-bold text-ink">{title}</legend>
      {hint && <p className="hint clear-both mb-3">{hint}</p>}
      {rows.length > 0 && (
        <div className="clear-both overflow-x-auto"><table className="w-full"><thead><tr>{columns.map((c) => <th key={c.name} className="pr-2 pb-1 text-left text-[0.9375rem] font-semibold text-ink">{c.label}</th>)}<th><span className="sr-only">Remove</span></th></tr></thead><tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {columns.map((c) => <td key={c.name} className={cx("pr-2 pb-2", c.width)}><input className="input min-h-10" value={row[c.name]} aria-label={`${c.label}, row ${i + 1}`} inputMode={c.numeric ? "decimal" : undefined} readOnly={c.locked?.(row)} disabled={c.locked?.(row)} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, [c.name]: e.target.value } : r)))} /></td>)}
              <td className="pb-2 text-right"><button type="button" className="link" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button></td>
            </tr>
          ))}
        </tbody></table></div>
      )}
      <button type="button" className="btn btn-line btn-sm clear-both" onClick={() => setRows([...rows, { ...blank }])}>{add}</button>
    </fieldset>
  )
}

function Photos({ images, setImages }: { images: string[]; setImages: (update: (now: string[]) => string[]) => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <fieldset className="border-t border-line pt-5">
      <legend className="float-left mb-3 w-full text-lg font-bold text-ink">Photos</legend>
      <ul className="clear-both mb-3 flex flex-wrap gap-3">
        {images.map((url, i) => (
          <li key={url} className="w-28"><span className="photo relative block aspect-square border border-line"><Image src={url} alt={`Photo ${i + 1}`} fill sizes="112px" className="object-contain p-1" /></span>
            <span className="mt-1 flex justify-between text-sm">{i === 0 ? <strong className="text-ink">Main</strong> : <button type="button" className="link" onClick={() => setImages((now) => [url, ...now.filter((u) => u !== url)])}>Make main</button>}<button type="button" className="link" aria-label={`Remove photo ${i + 1}`} onClick={() => setImages((now) => now.filter((u) => u !== url))}>Remove</button></span>
          </li>
        ))}
      </ul>
      <input type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label="Add photos" disabled={busy} className="block max-w-full text-[0.9375rem] file:btn file:btn-line file:btn-sm file:mr-3" onChange={async (e) => {
        const input = e.target
        setBusy(true)
        for (const file of Array.from(input.files ?? [])) { const url = await uploadPhoto(file); if (url) setImages((now) => [...now, url]) }
        input.value = ""; setBusy(false)
      }} />
      <p className="hint">{busy ? "Uploading" : "JPG, PNG or WebP, up to 5 MB each. A square photo on a plain background looks best."}</p>
    </fieldset>
  )
}

export function ProductForm({ action, values, categories, brands, seller = false, children }: { action: AnyAction; values: ProductValues; categories: Choice[]; brands: Choice[]; seller?: boolean; children?: React.ReactNode }) {
  const [images, setImages] = useState(values.images)
  const [specs, setSpecs] = useState(values.specs)
  const [variants, setVariants] = useState(values.variants)
  const [tiers, setTiers] = useState(values.tiers)
  // Saved options show the stock as it is now, not as it was when the page opened.
  const current = variants.map((v) => ({ ...v, stock: values.variants.find((saved) => v.id && saved.id === v.id)?.stock ?? v.stock }))
  const statuses = [{ value: "DRAFT", label: "Draft, hidden" }, ...(values.status === "REVIEW" && !seller ? [{ value: "REVIEW", label: "Waiting for review" }] : []), { value: "ACTIVE", label: seller ? "On sale" : "On sale in the shop" }, { value: "ARCHIVED", label: "Archived, no longer sold" }]
  return (
    <ActionForm action={action} success="Saved" extra={{ id: values.id, images, specs, variants, tiers }} className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-6">
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <Field name="name" label="Name" required defaultValue={values.name} className="sm:col-span-2" /><Field name="summary" label="One line under the name" defaultValue={values.summary} className="sm:col-span-2" hint="The most useful facts, for example 5 V, 16 MHz, header pins included." />
          <Field name="price" label="Price in taka" required inputMode="decimal" defaultValue={values.price} /><Field name="compareAtPrice" label="Old price in taka" inputMode="decimal" defaultValue={values.compareAtPrice} hint="Shown crossed out. Use only a price you really charged." />
          <Field name="sku" label="Code" required defaultValue={values.sku} hint="Printed on price tags as a barcode." />{!seller && <Field name="costPrice" label="What you paid for it, in taka" inputMode="decimal" defaultValue={values.costPrice} hint="Only for reports. Customers never see it." />}
          {!values.id && !variants.length && <Field name="stock" label="In stock now" inputMode="numeric" defaultValue={values.stock} />}
          <Field as="textarea" name="description" label="Description" rows={7} defaultValue={values.description} className="sm:col-span-2" hint="Say what it is for and what people often get wrong. ## makes a heading, - makes a list." />
        </div>
        <Photos images={images} setImages={setImages} />
        <Rows title="Specifications" rows={specs} setRows={setSpecs} blank={{ label: "", value: "" }} add="Add a line" columns={[{ name: "label", label: "What", width: "w-1/3" }, { name: "value", label: "Value" }]} />
        <Rows title="Options" hint="For sizes, colours or versions. Leave a price empty to use the main one. Change the stock of saved options on the stock page." rows={current} setRows={setVariants} blank={{ id: "", name: "", sku: "", price: "", costPrice: "", stock: "" }} add="Add an option" columns={[{ name: "name", label: "Name" }, { name: "sku", label: "Code" }, { name: "price", label: "Price in taka", numeric: true, width: "w-32" }, ...(seller ? [] : [{ name: "costPrice" as const, label: "You paid", numeric: true, width: "w-28" }]), { name: "stock", label: "In stock", numeric: true, width: "w-28", locked: (r) => Boolean(r.id) }]} />
        <Rows title="Bulk prices" hint="The cart applies these by itself. Options with their own price keep that price." rows={tiers} setRows={setTiers} blank={{ minQty: "", price: "" }} add="Add a bulk price" columns={[{ name: "minQty", label: "From this many", numeric: true, width: "w-40" }, { name: "price", label: "Price each, in taka", numeric: true }]} />
      </div>
      <div className="space-y-5 bg-panel p-5">
        <Field as="select" name="status" label="Status" defaultValue={values.status} options={statuses} /><Field as="select" name="categoryId" label="Category" defaultValue={values.categoryId} options={[{ value: "", label: "Choose one" }, ...categories]} /><Field as="select" name="brandId" label="Brand" defaultValue={values.brandId} options={[{ value: "", label: "No brand" }, ...brands]} />
        <div className="grid grid-cols-2 gap-4"><Field name="unit" label="Sold per" required defaultValue={values.unit} hint="pc, roll, kg" /><Field name="minQty" label="Smallest order" required inputMode="numeric" defaultValue={values.minQty} /><Field name="lowStockAt" label="Warn at" required inputMode="numeric" defaultValue={values.lowStockAt} hint="pieces left" /><Field name="warrantyMonths" label="Warranty" required inputMode="numeric" defaultValue={values.warrantyMonths} hint="months, 0 for none" /></div>
        {!seller && <Check name="isFeatured" label="Show it first in lists" defaultChecked={values.isFeatured} />}
        <details><summary className="link w-fit">{seller ? "Search engines" : "Web address and search engines"}</summary><div className="mt-3 space-y-4">{!seller && <Field name="slug" label="Web address" defaultValue={values.slug} hint="Changing it breaks links people already have." />}<Field name="metaTitle" label="Title in Google" defaultValue={values.metaTitle} /><Field as="textarea" name="metaDescription" label="Text in Google" rows={3} defaultValue={values.metaDescription} /></div></details>
        <div className="flex flex-wrap items-center gap-3"><Submit>Save</Submit>{children}</div>
      </div>
    </ActionForm>
  )
}
