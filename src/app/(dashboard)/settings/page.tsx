import Link from "next/link";
import { ArrowRight, Building2, Download, FileUp } from "lucide-react";
import { SettingsNav } from "@/components/layout/settings-nav";
import { PageHeader } from "@/components/layout/page-header";
import { isSupabaseConfigured } from "@/lib/env";
import { getOptionalAccess } from "@/lib/auth/access";
import { isPrismaConfigured } from "@/lib/prisma/client";
import { OrganisationForm } from "@/features/settings/organisation-form";
import { getOrganisationSettingsForUser } from "@/lib/database/repositories/organisations";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const configured = isSupabaseConfigured() && isPrismaConfigured();
  const settings = configured ? await getOrganisationSettingsForUser() ?? {} : {};
  const access = configured ? await getOptionalAccess("properties.read") : null;
  const owner = access?.role === "OWNER";
  return <>
    <PageHeader title="Settings" description="Your business, your apartment, your account and your data." />
    <SettingsNav />
    <div className="stack-gap">
      <section className="card panel">
        <div className="panel-head"><div><h2><Building2 size={17} style={{ verticalAlign: "-3px", marginRight: 6 }} />Apartment</h2><p>Name, address, check-in and check-out times, capacity and photos.</p></div><Link href="/properties" className="button button-secondary">Open apartment details<ArrowRight size={15} /></Link></div>
      </section>
      <OrganisationForm initial={settings} />
      <section className="card panel" id="data">
        <div className="panel-head"><div><h2>Your data</h2><p>Download everything (bookings, guests, payments, blocked dates and housekeeping) as one Excel file, for reports or a backup. The app stays your main record. Keep the file private: it contains guest contact details.</p></div>
          {owner ? <a href="/api/backup/export" className="button button-primary"><Download size={16} />Download Excel</a> : <span className="muted">Only the owner can download data.</span>}</div>
        {owner ? <div className="panel-foot"><Link href="/guests/import" className="text-link"><FileUp size={14} style={{ verticalAlign: "-2px" }} /> Import guests from a CSV file</Link></div> : null}
      </section>
    </div>
  </>;
}
