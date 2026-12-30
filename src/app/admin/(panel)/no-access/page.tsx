import { Head } from "@/components/admin"

export default function NoAccess() {
  return <Head title="You cannot open this page" intro="Your staff role does not include it. An owner can change that under Staff roles." />
}
