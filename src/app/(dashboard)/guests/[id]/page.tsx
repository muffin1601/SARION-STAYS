import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { GuestForm } from "@/features/guests/guest-form";
import { load } from "@/features/shared/load";
import { isSectionEnabled } from "@/config/features";
import { getGuestForUser } from "@/lib/database/repositories/guests";
import { formatDate } from "@/lib/operations/dates";
import { formatMoney } from "@/lib/operations/money";

export const metadata = { title: "Guest" };

export default async function GuestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await load(() => getGuestForUser(id));
  if (result.unavailable) return <><PageHeader title="Guest" /><ModuleUnavailable state={result.unavailable} /></>;
  if (!result.data) notFound();
  const { guest, stays, lifetimeMinor, canEdit } = result.data;
  const currency = stays[0]?.currency ?? "INR";
  const showStays = isSectionEnabled("reservations");
  const completed = stays.filter((stay) => !["cancelled", "no_show"].includes(stay.status)).length;
  return <>
    <PageHeader crumbs={[{ label: "Guests", href: "/guests" }, { label: guest.fullName }]} title={guest.fullName} description={[guest.phone, guest.email].filter(Boolean).join(" · ") || "No contact details yet"} actions={canEdit && showStays ? <Link className="button button-primary" href="/reservations/new"><Plus size={16} />New reservation</Link> : null} />
    {showStays ? <><div className="kpi-grid"><article className="card kpi"><span>Stays</span><strong>{completed}</strong><small>Excluding cancellations</small></article><article className="card kpi"><span>Lifetime value</span><strong>{formatMoney(lifetimeMinor, currency)}</strong><small>Booked totals</small></article><article className="card kpi"><span>Outstanding</span><strong>{formatMoney(stays.filter((stay) => !["cancelled", "no_show"].includes(stay.status)).reduce((sum, stay) => sum + Math.max(stay.balanceMinor, 0), 0), currency)}</strong><small>Across reservations</small></article><article className="card kpi"><span>Guest since</span><strong style={{ fontSize: 20 }}>{formatDate(guest.createdAt.slice(0, 10))}</strong><small>{guest.isVip ? "VIP guest" : "Profile created"}</small></article></div>
    <section className="card table-card" style={{ marginBottom: 16 }}><div className="panel" style={{ paddingBottom: 0 }}><h2>Stay history</h2></div>{stays.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Reference</th><th>Stay</th><th>Property</th><th>Status</th><th className="num">Total</th><th className="num">Balance</th></tr></thead><tbody>{stays.map((stay) => <tr key={stay.id}><td><Link className="row-link" href={`/reservations/${stay.id}`}>{stay.reference}</Link></td><td>{formatDate(stay.checkIn)} → {formatDate(stay.checkOut)}</td><td>{stay.property}<span className="sub">{stay.unit}</span></td><td><StatusBadge status={stay.status} /></td><td className="num">{formatMoney(stay.totalMinor, stay.currency)}</td><td className="num">{formatMoney(stay.balanceMinor, stay.currency)}</td></tr>)}</tbody></table></div> : <p className="muted" style={{ padding: "0 20px 20px" }}>No reservations yet.</p>}</section></> : null}
    <GuestForm id={guest.id} initial={guest} readOnly={!canEdit} />
  </>;
}
