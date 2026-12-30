import { changeStaff } from "@/app/admin/actions"
import { Head, List } from "@/components/admin"
import { ActionForm, Dialog, Field, Submit } from "@/components/form"
import { dayTime } from "@/lib/format"
import { requireStaff } from "@/server/auth"
import { db } from "@/server/db"
import { AddStaff, NewPassword } from "./add-staff"

export const metadata = { title: "Staff" }
export default async function Staff() {
  const me = await requireStaff("admin")
  const [people, roles] = await Promise.all([db.user.findMany({ where: { role: { in: ["ADMIN", "STAFF", "RIDER"] } }, include: { staffRole: true }, orderBy: [{ role: "asc" }, { name: "asc" }] }), db.staffRole.findMany({ orderBy: { name: "asc" } })])
  const options = [...roles.map((r) => ({ value: r.id, label: r.name })), { value: "RIDER", label: "Rider: only their own deliveries" }, { value: "ADMIN", label: "Owner: everything" }]
  return (
    <>
      <Head title="Staff" intro="Everyone who can sign in to the admin or the rider page."><Dialog trigger="Add a colleague" title="Add a colleague" className="btn-primary btn-sm"><AddStaff options={options} /></Dialog></Head>
      <List rows={people} empty="" columns={[
        { label: "Name", cell: (p) => <><span className="font-semibold text-ink">{p.name}</span>{p.id === me.id && " (you)"}</> }, { label: "Email", cell: (p) => p.email }, { label: "Role", cell: (p) => (p.role === "ADMIN" ? "Owner" : p.role === "RIDER" ? "Rider" : (p.staffRole?.name ?? "No role, cannot open anything")) },
        { label: "Last seen", cell: (p) => (p.lastSeenAt ? dayTime(p.lastSeenAt) : "Never") },
        { label: "", num: true, cell: (p) => p.id !== me.id && (
          <span className="inline-flex gap-2"><Dialog trigger="New password" title={`New password for ${p.name}`}><NewPassword id={p.id} /></Dialog>
          <Dialog trigger="Change" title={p.name}><ActionForm action={changeStaff} extra={{ id: p.id }} success="Changed. They have to sign in again." className="space-y-4"><Field as="select" name="role" label="Role" defaultValue={p.role === "STAFF" ? (p.staffRoleId ?? "") : p.role} options={[...options, { value: "CUSTOMER", label: "Remove from the team" }]} /><Submit>Save</Submit></ActionForm></Dialog></span>
        ) },
      ]} />
    </>
  )
}
