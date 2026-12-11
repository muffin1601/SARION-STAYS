import { PageHeader } from "@/components/layout/page-header";
import { GuestImporter } from "@/features/guests/guest-importer";

export const metadata = { title: "Import guests" };

export default function ImportGuestsPage() {
  return <><PageHeader crumbs={[{ label: "Guests", href: "/guests" }, { label: "Import" }]} title="Import guests from CSV" description="Bring in your previous guests' details. Nothing is saved until you press Import." /><GuestImporter /></>;
}
