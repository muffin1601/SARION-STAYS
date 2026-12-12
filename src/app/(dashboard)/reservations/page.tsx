import Link from "next/link";
import { ClipboardCheck, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { load } from "@/features/shared/load";
import { listReservationsForUser } from "@/lib/database/repositories/reservations";
import { formatDate } from "@/lib/operations/dates";
import { formatMoney } from "@/lib/operations/money";
import { reservationSources } from "@/lib/operations/reservations";

export const metadata = { title: "Bookings" };

const views = [["upcoming", "Upcoming"], ["arrivals", "Arrivals today"], ["in_house", "In house"], ["departures", "Departures today"], ["all", "All"]] as const;

export default async function ReservationsPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; status?: string; property?: string; page?: string }> }) {
  const params = await searchParams;
  const view = views.some(([key]) => key === params.view) ? params.view! : "upcoming";
  const page = Math.max(Number.parseInt(params.page || "1", 10) || 1, 1);
  const result = await load(() => listReservationsForUser({ view, search: params.q, status: params.status, propertyId: params.property || undefined, page }));
  const href = (overrides: Record<string, string | undefined>) => { const query = new URLSearchParams(); const merged = { view, q: params.q, status: params.status, property: params.property, ...overrides }; for (const [key, value] of Object.entries(merged)) if (value && value !== "all") query.set(key, value); if (merged.view === "all") query.set("view", "all"); return `/reservations?${query}`; };
  const header = <PageHeader title="Bookings" description="Every stay at your apartment: who is coming, who is staying and what is still owed." actions={<Link href="/reservations/new" className="button button-primary"><Plus size={17} />Add booking</Link>} />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const totalPages = Math.max(Math.ceil(data.total / data.pageSize), 1);
  return <>
    {header}
    <nav className="segmented" aria-label="Booking views">{views.map(([key, label]) => <Link key={key} href={href({ view: key, page: undefined })} className={view === key ? "active" : undefined} aria-current={view === key ? "page" : undefined}>{label}</Link>)}</nav>
    <form className="toolbar"><input type="hidden" name="view" value={view} /><label className="search-field"><Search size={17} /><input name="q" defaultValue={params.q} placeholder="Guest name, phone, email or reference…" /><span className="sr-only">Search bookings</span></label>
      {data.properties.length > 1 ? <select className="select" name="property" defaultValue={params.property || ""} aria-label="Filter by property"><option value="">All properties</option>{data.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</select> : null}
      {view === "all" ? <select className="select" name="status" defaultValue={params.status || "all"} aria-label="Filter by status"><option value="all">All statuses</option>{["tentative", "confirmed", "checked_in", "checked_out", "cancelled", "no_show"].map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}</select> : null}
      <button className="button button-secondary">Apply</button></form>
    {data.items.length ? <section className="card table-card"><div className="table-scroll"><table className="data-table">
      <thead><tr><th>Reference</th><th>Guest</th><th>Stay</th>{data.properties.length > 1 ? <th>Property / unit</th> : null}<th>Status</th><th className="num">Total</th><th className="num">Balance</th></tr></thead>
      <tbody>{data.items.map((row) => <tr key={row.id}>
        <td><Link className="row-link" href={`/reservations/${row.id}`}>{row.reference}</Link><span className="sub">{reservationSources[row.source] ?? row.source}</span></td>
        <td>{row.guest.fullName}{row.guest.isVip ? " ★" : ""}<span className="sub">{row.guest.phone || ""}</span></td>
        <td>{formatDate(row.checkIn)} → {formatDate(row.checkOut)}<span className="sub">{row.guests} guest{row.guests === 1 ? "" : "s"}{row.checkIn === data.today ? " · arriving today" : row.checkOut === data.today ? " · leaving today" : ""}</span></td>
        {data.properties.length > 1 ? <td>{row.property}<span className="sub">{row.unit}</span></td> : null}
        <td><StatusBadge status={row.status} /></td>
        <td className="num">{formatMoney(row.totalMinor, row.currency)}</td>
        <td className={`num ${row.balanceMinor > 0 && !["cancelled", "no_show"].includes(row.status) ? "danger-text" : "muted"}`}>{formatMoney(row.balanceMinor, row.currency)}</td>
      </tr>)}</tbody></table></div></section>
      : <div className="card"><EmptyState icon={ClipboardCheck} title={params.q ? "No matching bookings" : "No bookings yet"} description={params.q ? "Try a different search or view." : view === "upcoming" ? "Add a booking to track the guest, the dates and the payment." : "No reservations match this view today."} action={!params.q && view === "upcoming" ? { label: "Add booking", href: "/reservations/new" } : undefined} /></div>}
    {data.total > data.pageSize ? <nav className="pagination" aria-label="Booking pages"><span>Page {data.page} of {totalPages} · {data.total} bookings</span><div>{data.page > 1 ? <Link className="button button-secondary" href={href({ page: String(data.page - 1) })}>Previous</Link> : null}{data.page < totalPages ? <Link className="button button-secondary" href={href({ page: String(data.page + 1) })}>Next</Link> : null}</div></nav> : null}
  </>;
}
