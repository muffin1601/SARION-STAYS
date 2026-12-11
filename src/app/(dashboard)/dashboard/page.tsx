import Link from "next/link";
import { AlertTriangle, ArrowUpRight, Building2, CalendarDays, CheckCircle2, CircleDashed, DoorOpen, Plus, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { getDashboardData } from "@/features/dashboard/queries";
import { StatusBadge } from "@/components/ui/status-badge";
import { load } from "@/features/shared/load";
import { getHostSummaryForUser } from "@/lib/database/repositories/operations-dashboard";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { stats, recent, configured, schemaReady } = await getDashboardData();
  const ops = schemaReady ? await load(getHostSummaryForUser).catch(() => null) : null;
  const summary = ops?.data;
  const tiles = summary ? ([
    ["Closed today", summary.closedToday, "/calendar"],
    ["Closures, next 30 days", summary.closuresNext30, "/calendar"],
    ["Portal calendars", summary.feeds, "/calendar"],
    ["Portal sync errors", summary.feedErrors, "/calendar"],
    ["Guests on file", summary.guests, "/guests"],
    ["Import guests (CSV)", "↑", "/guests/import"],
  ] as const).filter((tile) => tile[1] !== null) : [];
  const cards = [
    ["Total properties", stats.totalProperties, Building2, "In your organisation"],
    ["Active properties", stats.activeProperties, CheckCircle2, "Ready for operations"],
    ["Rentable units", stats.totalUnits, DoorOpen, "Across all properties"],
    ["Active units", stats.activeUnits, CheckCircle2, "Currently bookable"],
    ["Guests on file", summary?.guests ?? 0, UsersRound, "Imported and added guests"],
  ] as const;
  const completeSteps = [configured, schemaReady, Boolean(stats.totalProperties), Boolean(stats.totalUnits)].filter(Boolean).length;

  return <div className="premium-dashboard">
    <PageHeader
      eyebrow="Operations overview"
      title="Good day"
      description="Your properties, their availability across every portal, and your guest records."
      actions={<Link href="/properties/new" className="button button-primary"><Plus size={17} />Add property</Link>}
    />
    {!schemaReady ? <div className="setup-banner"><AlertTriangle size={19} /><div><strong>{configured ? "Database schema has not been applied" : "Connect Supabase and PostgreSQL to activate live operations"}</strong><p>{configured ? "Authentication is connected, but the required public application tables are absent. Apply the reviewed Module 1 migration only to an approved database before using live operations." : "Add the Auth and Prisma connection variables and apply the included migration; no sample business records are being shown."}</p></div></div> : null}

    <section className="stats-grid premium-stats-grid" aria-label="Portfolio statistics">
      {cards.map(([label, value, Icon, help]) => <article className="card stat-card dashboard-metric-card" key={label}>
        <div className="metric-card-top"><span>{label}</span><span className="metric-icon"><Icon size={17} /></span></div>
        <strong>{value}</strong>
        <div className="metric-card-footer"><small>{help}</small></div>
      </article>)}
    </section>

    <div className="dashboard-grid premium-dashboard-grid">
      <section className="card section-card dashboard-list-card">
        <div className="section-heading"><div><p className="section-kicker">Portfolio</p><h2>Recently added properties</h2><p>Latest additions to your portfolio</p></div><Link href="/properties" className="text-link">View all <ArrowUpRight size={14} /></Link></div>
        {recent.length ? <div className="checklist recent-properties">{recent.map((property) => <Link key={property.id} href={`/properties/${property.id}`} className="recent-property"><div className="recent-property-icon"><Building2 size={17} /></div><div className="recent-property-name"><strong>{property.name}</strong><span>{property.city}, {property.state}</span></div><StatusBadge status={property.status} /><ArrowUpRight className="recent-property-arrow" size={16} /></Link>)}</div> : <div className="empty-state"><div className="empty-icon"><Building2 size={21} /></div><h3>No properties yet</h3><p>Create your first property to begin configuring units, amenities, staff and channel mappings.</p><Link className="button button-primary" href="/properties/new">Add first property</Link></div>}
        {tiles.length ? <div className="ops-strip">{tiles.map(([label, value, href]) => <Link key={label} href={href} className={label === "Portal sync errors" && Number(value) > 0 ? "alert" : undefined}><strong>{value}</strong><span>{label}</span></Link>)}</div> : ops?.unavailable?.kind === "schema" ? <div className="setup-banner" style={{ marginTop: 16, marginBottom: 0 }}><AlertTriangle size={19} /><div><strong>Operations modules need a database update</strong><p>{ops.unavailable.message}</p></div></div> : null}
      </section>
      <aside className="card section-card onboarding-card">
        <div className="section-heading"><div><p className="section-kicker">Workspace setup</p><h2>Onboarding</h2><p>Foundation checklist</p></div><span className="onboarding-count">{completeSteps}/4</span></div><div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={4} aria-valuenow={completeSteps} aria-label="Setup progress"><i style={{ width: `${completeSteps * 25}%` }} /></div>
        <ul className="checklist">{([["Branding", true, "Complete", "Pending"], ["Supabase", configured, "Connected", "Required"], ["Application schema", schemaReady, "Ready", "Required"], ["First property", Boolean(stats.totalProperties), "Complete", "Pending"], ["Rentable units", Boolean(stats.totalUnits), "Complete", "Pending"], ["Portal calendars", Boolean(summary?.feeds), "Connected", "Pending"]] as const).map(([name, done, yes, no]) => <li key={name} className={done ? "done" : undefined}>{done ? <CheckCircle2 size={17} /> : name === "Portal calendars" ? <CalendarDays size={17} /> : <CircleDashed size={17} />}<strong>{name}</strong><span>{done ? yes : no}</span></li>)}</ul>
      </aside>
    </div>
  </div>;
}
