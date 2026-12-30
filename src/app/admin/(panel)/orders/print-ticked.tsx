"use client"

import { toast } from "sonner"

/** Opens the print page for the rows ticked in the surrounding form. */
export function PrintTicked({ type, children }: { type: string; children: React.ReactNode }) {
  return (
    <button type="button" className="btn btn-line btn-sm" onClick={(e) => {
      const ids = new FormData(e.currentTarget.form!).getAll("ids[]")
      if (ids.length) window.open(`/admin/print?type=${type}&ids=${ids.join(",")}`, "_blank")
      else toast.error("Tick the rows first.")
    }}>{children}</button>
  )
}
