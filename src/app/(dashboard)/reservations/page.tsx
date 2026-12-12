import Link from "next/link";
import { ClipboardCheck, Plus, Search, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { BookingStatusBadge, PaymentBadge, StayTypeBadge, StayWhen, bookingStatusLabels } from "@/components/ui/booking-bits";
import { EmptyState } from "@/components/ui/empty-state";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { load } from "@/features/shared/load";
import { listReservationsForUser } from "@/lib/database/repositories/reservations";
import { formatMoney } from "@/lib/operations/money";
import { reservationSources } from "@/lib/operations/reservations";

export const metadata = { title: "Bookings" };

const views = [["upcoming", "Upcoming"], ["in_house", "Staying now"], ["arrivals", "Arriving today"], ["departures", "Leaving today"], ["day_use", "Day-use today"], ["past", "Past"], ["all", "All"]] as const;
type Params = { view?: string; q?: string; status?: string; type?: string; payment?: string; from?: string; to?: string; page?: string };

export default async function ReservationsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const view = views.some(([key]) => key === params.view) ? params.view! : "upcoming";
  const page = Math.max(Number.parseInt(params.page || "1", 10) || 1, 1);
  const result = await load(() => listReservationsForUser({ view, search: params.q, status: params.status, type: params.type, payment: params.payment, from: params.from, to: params.to, page }));
  const filters = { q: params.q, status: params.status, type: params.type, payment: params.payment, from: params.from, to: params.to };
  const filtered = Object.values(filters).some((value) => value && value !== "all");
  const href = (overrides: Record<string, string | undefined>) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ view, ...filters, ...overrides })) if (value && value !== "all" && !(key === "view" && value === "upcoming")) query.set(key, value);
    if (overrides.view === "all") query.set("view", "all");
    return `/reservations${query.size ? `?${query}` : ""}`;
  };
  const header = <PageHeader title="Bookings" description="Every stay, what was paid and what is still owed." actions={<Link href="/reservations/new" className="button button-primary"><Plus size={17} />Add booking</Link>} />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const totalPages = Math.max(Math.ceil(data.total / data.pageSize), 1);
  const currency = data.summary.currency;

  return <>
    {header}
    <nav className="segmented" aria-label="Booking views">{views.map(([key, label]) => <Link key={key} href={href({ view: key, page: undefined })} className={view === key ? "active" : undefined} aria-current={view === key ? "page" : undefined}>{label}</Link>)}</nav>
    <form className="filter-bar card">
      {view !== "upcoming" ? <input type="hidden" name="view" value={view} /> : null}
      <label className="search-field grow"><Search size={17} /><input name="q" defaultValue={params.q} placeholder="Guest name, phone or booking code" /><span className="sr-only">Search bookings</span></label>
      <label className="filter-field"><span>From</span><input type="date" name="from" defaultValue={params.from} /></label>
      <label className="filter-field"><span>To</span><input type="date" name="to" defaultValue={params.to} /></label>
      <label className="filter-field"><span>Type</span><select name="type" defaultValue={params.type || "all"}><option value="all">Any</option><option value="overnight">Overnight</option><option value="day_use">Day-use</option></select></label>
      <label className="filter-field"><span>Booking</span><select name="status" defaultValue={params.status || "all"}><option value="all">Any status</option>{Object.entries(bookingStatusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="filter-field"><span>Payment</span><select name="payment" defaultValue={params.payment || "all"}><option value="all">Any</option><option value="paid">Paid</option><option value="partial">Partially paid</option><option value="pending">Pending</option></select></label>
      <div className="filter-actions"><button className="button button-secondary">Apply</button>{filtered ? <Link className="button button-ghost" href={href({ q: undefined, status: undefined, type: undefined, payment: undefined, from: undefined, to: undefined, page: undefined })}><X size={15} />Clear</Link> : null}</div>
    </form>

    {data.items.length ? <>
      <div className="summary-strip" aria-label="Totals for these bookings">
        <div><span>Bookings</span><strong>{data.total}</strong></div>
        <div><span>Booking value</span><strong>{formatMoney(data.summary.totalMinor, currency)}</strong></div>
        <div><span>Received</span><strong className="positive-text">{formatMoney(data.summary.paidMinor, currency)}</strong></div>
        <div><span>Still owed</span><strong className={data.summary.owedMinor ? "danger-text" : undefined}>{formatMoney(data.summary.owedMinor, currency)}</strong></div>
      </div>
      <section className="card table-card"><div className="table-scroll"><table className="data-table" data-nosort>
        <thead><tr><th>Guest</th><th>Type</th><th>Stay</th><th>Status</th><th className="num">Total</th><th className="num">Received</th><th className="num">Balance</th><th>Payment</th></tr></thead>
        <tbody>{data.items.map((row) => {
          const live = row.paymentStatus !== null;
          const when = row.checkIn === data.today && row.stayType !== "day_use" ? "arriving today" : row.checkOut === data.today && row.stayType !== "day_use" ? "leaving today" : undefined;
          return <tr key={row.id}>
            <td><Link className="row-link" href={`/reservations/${row.id}`}>{row.guest.fullName}</Link><span className="sub">{[row.guest.phone, reservationSources[row.source] ?? row.source].filter(Boolean).join(" · ")}</span></td>
            <td><StayTypeBadge stayType={row.stayType} /></td>
            <td><StayWhen stay={row} extra={[`${row.guests} guest${row.guests === 1 ? "" : "s"}`, when].filter(Boolean).join(" · ")} /></td>
            <td><BookingStatusBadge status={row.status} /></td>
            <td className="num">{formatMoney(row.totalMinor, row.currency)}</td>
            <td className="num">{formatMoney(row.paidMinor, row.currency)}</td>
            <td className={`num ${live && row.balanceMinor > 0 ? "danger-text" : "muted"}`}>{formatMoney(Math.max(row.balanceMinor, 0), row.currency)}</td>
            <td><PaymentBadge status={row.paymentStatus} /></td>
          </tr>;
        })}</tbody></table></div></section>
    </> : <div className="card"><EmptyState icon={ClipboardCheck} title={filtered ? "No matching bookings" : view === "upcoming" ? "No upcoming bookings" : "Nothing here"} description={filtered ? "Try different filters, or clear them." : view === "upcoming" ? "Add a booking to track the guest, the dates and the payment." : "No bookings match this view."} action={!filtered && view === "upcoming" ? { label: "Add booking", href: "/reservations/new" } : undefined} /></div>}
    {data.total > data.pageSize ? <nav className="pagination" aria-label="Booking pages"><span>Page {data.page} of {totalPages} · {data.total} bookings</span><div>{data.page > 1 ? <Link className="button button-secondary" href={href({ page: String(data.page - 1) })}>Previous</Link> : null}{data.page < totalPages ? <Link className="button button-secondary" href={href({ page: String(data.page + 1) })}>Next</Link> : null}</div></nav> : null}
  </>;
}
