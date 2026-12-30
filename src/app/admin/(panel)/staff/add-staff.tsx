"use client"

import { useState } from "react"
import { addStaff, resetStaffPassword } from "@/app/admin/actions"
import { ActionForm, Field, Submit } from "@/components/form"
import { CopyButton } from "@/components/shop"

/** Shown once. It is stored hashed, so nobody can look it up later. */
const Password = ({ value }: { value: string }) => (
  <div className="space-y-3"><p>Give your colleague this password. It is shown only once, and they can change it after signing in.</p><p className="border border-line bg-panel p-3 text-lg font-semibold text-ink"><code>{value}</code></p><CopyButton text={value}>Copy password</CopyButton></div>
)

export function AddStaff({ options }: { options: { value: string; label: string }[] }) {
  const [done, setDone] = useState<{ password: string | null } | null>(null)
  if (done) return done.password ? <Password value={done.password} /> : <p>This person already had an account. They can now sign in to the admin with their usual password.</p>
  return (
    <ActionForm keepOpen action={addStaff} onDone={(d) => setDone(d as { password: string | null })} className="space-y-4">
      <Field name="name" label="Name" required /><Field name="email" label="Email" type="email" required /><Field as="select" name="role" label="Role" options={options} /><Submit busy="Adding">Add</Submit>
    </ActionForm>
  )
}

export function NewPassword({ id }: { id: string }) {
  const [password, setPassword] = useState("")
  if (password) return <Password value={password} />
  return (
    <ActionForm keepOpen action={resetStaffPassword} extra={{ id }} onDone={(d) => setPassword((d as { password: string }).password)} className="space-y-4">
      <p>The old password stops working, and they are signed out everywhere.</p><Submit busy="Making it">Make a new password</Submit>
    </ActionForm>
  )
}
