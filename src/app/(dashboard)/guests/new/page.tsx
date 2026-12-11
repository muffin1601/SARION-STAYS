import { PageHeader } from "@/components/layout/page-header";
import { GuestForm } from "@/features/guests/guest-form";

export const metadata = { title: "Add guest" };

export default function NewGuestPage() {
  return <><PageHeader crumbs={[{ label: "Guests", href: "/guests" }, { label: "New" }]} title="Add guest" description="Create a guest profile before or independently of a reservation." /><GuestForm /></>;
}
