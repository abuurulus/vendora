"use client"

import { useState } from "react"
import { importProductsAction } from "@/app/admin/catalog-actions"
import { ActionForm, Field, Submit } from "@/components/form"
import { plural } from "@/lib/format"

export function ImportForm() {
  const [result, setResult] = useState<{ created: number; updated: number; problems: string[] } | null>(null)
  return (
    <div>
      <ActionForm action={importProductsAction} onDone={(d) => setResult(d as typeof result)} className="space-y-4"><Field name="file" type="file" label="CSV file" required accept=".csv,text/csv" /><Submit busy="Importing">Import</Submit></ActionForm>
      {result && (
        <div className="mt-6" role="status">
          <p className="notice notice-good">{plural(result.created, "product")} added, {result.updated} updated.</p>
          {result.problems.length > 0 && <div className="mt-4"><h2 className="mb-1 text-lg">{plural(result.problems.length, "line")} left out</h2><ul className="max-h-80 divide-y divide-line overflow-y-auto border-y border-line">{result.problems.map((p) => <li key={p} className="py-1.5">{p}</li>)}</ul></div>}
        </div>
      )}
    </div>
  )
}
