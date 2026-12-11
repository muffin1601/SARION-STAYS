import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { load } from "@/features/shared/load";
import { getReportForUser } from "@/lib/database/repositories/reports";
import { addDays, addMonths, formatDate, isIsoDate, startOfMonth, todayInZone } from "@/lib/operations/dates";
import { formatMoney } from "@/lib/operations/money";
import { paymentMethods } from "@/lib/validations/operations";

export const metadata = { title: "Reports" };
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  const width = max > 0 ? Math.max((value / max) * 100, value > 0 ? 2 : 0) : 0;
  return <div className="bar-cell" title={label}><div className="bar-track" aria-hidden="true"><div className="bar-fill" style={{ width: `${Math.min(width, 100)}%` }} /></div><b>{label}</b></div>;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; property?: string }> }) {
  const params = await searchParams;
  const today = todayInZone();
  const from = isIsoDate(params.from) ? params.from : startOfMonth(today);
  const toInclusive = isIsoDate(params.to) && params.to >= from ? params.to : addDays(addMonths(startOfMonth(today), 1), -1);
  const to = addDays(toInclusive, 1);
  const tooLong = (Date.parse(to) - Date.parse(from)) / 86_400_000 > 731;
  const header = <PageHeader eyebrow="Insights" title="Reports" description="Occupancy, revenue and collections for any period. Revenue is accrued per night, so stays crossing the period boundary are split." />;
  if (tooLong) return <>{header}<div className="setup-banner"><div><strong>Choose a shorter period</strong><p>Reports cover at most two years.</p></div></div></>;
  const result = await load(() => getReportForUser({ from, to, propertyId: params.property || undefined }));
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const m = data.overall;
  const currency = data.currency;
  const presets = [["This month", startOfMonth(today), addDays(addMonths(startOfMonth(today), 1), -1)], ["Last month", addMonths(startOfMonth(today), -1), addDays(startOfMonth(today), -1)], ["Next 30 days", today, addDays(today, 29)], ["Year to date", `${today.slice(0, 4)}-01-01`, today]] as const;
  const query = (start: string, end: string) => `/reports?${new URLSearchParams({ from: start, to: end, ...(params.property ? { property: params.property } : {}) })}`;
  const maxPropertyRevenue = Math.max(...data.byProperty.map((row) => row.metrics.roomRevenueMinor), 0);
  const maxSourceRevenue = Math.max(...data.bySource.map((row) => row.metrics.roomRevenueMinor), 0);
  const maxMethod = Math.max(...data.payments.byMethod.map((row) => row.amountMinor), 0);
  return <>{header}
    <form className="toolbar"><label className="field" style={{ flexDirection: "row", alignItems: "center" }}><span className="muted">From</span><input className="select" type="date" name="from" defaultValue={from} /></label><label className="field" style={{ flexDirection: "row", alignItems: "center" }}><span className="muted">To</span><input className="select" type="date" name="to" defaultValue={toInclusive} /></label>
      {data.properties.length > 1 ? <select className="select" name="property" defaultValue={params.property || ""} aria-label="Property"><option value="">All properties</option>{data.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</select> : null}
      <button className="button button-secondary">Apply</button><a className="button button-ghost" href={`/api/reports/export?${new URLSearchParams({ from, to: toInclusive, ...(params.property ? { property: params.property } : {}) })}`}>Export CSV</a></form>
    <nav className="segmented" aria-label="Period presets">{presets.map(([label, start, end]) => <Link key={label} href={query(start, end)} className={from === start && toInclusive === end ? "active" : undefined}>{label}</Link>)}</nav>
    {data.mixedCurrencies ? <div className="setup-banner"><div><strong>Multiple currencies</strong><p>Reservations in this period use more than one currency; totals add raw amounts. Filter by property for exact figures.</p></div></div> : null}
    <p className="muted" style={{ margin: "0 0 12px" }}>{formatDate(from)} – {formatDate(toInclusive)} · {data.totalUnits} active unit{data.totalUnits === 1 ? "" : "s"}</p>
    <section className="kpi-grid" aria-label="Key figures">
      <article className="card kpi"><span>Occupancy</span><strong>{percent(m.occupancy)}</strong><small>{m.soldNights} of {m.availableNights} unit-nights</small></article>
      <article className="card kpi"><span>Room revenue</span><strong>{formatMoney(m.roomRevenueMinor, currency)}</strong><small>Accrued for nights in period</small></article>
      <article className="card kpi"><span>ADR</span><strong>{formatMoney(m.adrMinor, currency)}</strong><small>Average rate per sold night</small></article>
      <article className="card kpi"><span>RevPAR</span><strong>{formatMoney(m.revparMinor, currency)}</strong><small>Revenue per available night</small></article>
      <article className="card kpi"><span>Reservations</span><strong>{m.reservations}</strong><small>Avg stay {m.averageStay.toFixed(1)} nights</small></article>
      <article className="card kpi"><span>Cancellations / no-shows</span><strong>{m.cancellations}</strong><small>Overlapping this period</small></article>
      <article className="card kpi"><span>Collected (net)</span><strong>{formatMoney(data.payments.netMinor, currency)}</strong><small>{formatMoney(data.payments.refundedMinor, currency)} refunded</small></article>
    </section>
    <div className="ops-grid">
      <section className="card table-card"><div className="panel" style={{ paddingBottom: 6 }}><h2>By property</h2></div><div className="table-scroll"><table className="data-table"><thead><tr><th>Property</th><th className="num">Occupancy</th><th className="num">Nights</th><th className="num">ADR</th><th>Revenue</th></tr></thead><tbody>
        {data.byProperty.map((row) => <tr key={row.group}><td>{row.label}</td><td className="num">{percent(row.metrics.occupancy)}</td><td className="num">{row.metrics.soldNights}</td><td className="num">{formatMoney(row.metrics.adrMinor, currency)}</td><td><Bar value={row.metrics.roomRevenueMinor} max={maxPropertyRevenue} label={formatMoney(row.metrics.roomRevenueMinor, currency)} /></td></tr>)}
      </tbody></table></div></section>
      <div className="ops-stack">
        <section className="card table-card"><div className="panel" style={{ paddingBottom: 6 }}><h2>By source</h2></div>{data.bySource.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Source</th><th className="num">Stays</th><th>Revenue</th></tr></thead><tbody>
          {data.bySource.map((row) => <tr key={row.group}><td>{row.label}{row.metrics.cancellations ? <span className="sub">{row.metrics.cancellations} cancelled</span> : null}</td><td className="num">{row.metrics.reservations}</td><td><Bar value={row.metrics.roomRevenueMinor} max={maxSourceRevenue} label={formatMoney(row.metrics.roomRevenueMinor, currency)} /></td></tr>)}
        </tbody></table></div> : <p className="muted" style={{ padding: "0 20px 20px" }}>No reservations in this period.</p>}</section>
        <section className="card table-card"><div className="panel" style={{ paddingBottom: 6 }}><h2>Collections by method</h2></div>{data.payments.byMethod.length ? <div className="table-scroll"><table className="data-table"><tbody>
          {data.payments.byMethod.map((row) => <tr key={row.method}><td>{paymentMethods[row.method] ?? row.method}</td><td><Bar value={row.amountMinor} max={maxMethod} label={formatMoney(row.amountMinor, currency)} /></td></tr>)}
        </tbody></table></div> : <p className="muted" style={{ padding: "0 20px 20px" }}>No payments recorded in this period.</p>}</section>
      </div>
    </div>
  </>;
}
