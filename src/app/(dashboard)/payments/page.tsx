import Link from "next/link";
import { CircleDollarSign } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { load } from "@/features/shared/load";
import { listOutstandingForUser, listPaymentsForUser } from "@/lib/database/repositories/payments";
import { addDays, addMonths, formatDate, isIsoDate, startOfMonth, todayInZone } from "@/lib/operations/dates";
import { formatMoney } from "@/lib/operations/money";
import { paymentMethods } from "@/lib/validations/operations";

export const metadata = { title: "Payments" };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ tab?: string; from?: string; to?: string; property?: string; method?: string; page?: string }> }) {
  const params = await searchParams;
  const tab = params.tab === "outstanding" ? "outstanding" : "ledger";
  const today = todayInZone();
  const from = isIsoDate(params.from) ? params.from : startOfMonth(today);
  const toInclusive = isIsoDate(params.to) && params.to >= from ? params.to : addDays(addMonths(startOfMonth(today), 1), -1);
  const page = Math.max(Number.parseInt(params.page || "1", 10) || 1, 1);
  const header = <PageHeader eyebrow="Finance" title="Payments" description="Money received and refunded against reservations, and balances still owed. Record payments from a reservation's page." />;
  const tabs = <nav className="segmented"><Link href="/payments" className={tab === "ledger" ? "active" : undefined}>Ledger</Link><Link href="/payments?tab=outstanding" className={tab === "outstanding" ? "active" : undefined}>Outstanding balances</Link></nav>;

  if (tab === "outstanding") {
    const result = await load(() => listOutstandingForUser({ propertyId: params.property || undefined }));
    if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
    const rows = result.data;
    const byCurrency = rows.reduce<Record<string, number>>((acc, row) => ({ ...acc, [row.currency]: (acc[row.currency] ?? 0) + row.balanceMinor }), {});
    return <>{header}{tabs}
      <div className="kpi-grid">{Object.entries(byCurrency).map(([currency, minor]) => <article className="card kpi" key={currency}><span>Total outstanding</span><strong>{formatMoney(minor, currency)}</strong><small>{rows.length} reservation{rows.length === 1 ? "" : "s"}</small></article>)}<article className="card kpi"><span>Overdue</span><strong className={rows.some((row) => row.overdue) ? "danger-text" : undefined}>{rows.filter((row) => row.overdue).length}</strong><small>Past due date or departed</small></article></div>
      {rows.length ? <section className="card table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>Reservation</th><th>Guest</th><th>Stay</th><th>Due by</th><th className="num">Total</th><th className="num">Balance</th></tr></thead><tbody>
        {rows.map((row) => <tr key={row.id}><td><Link className="row-link" href={`/reservations/${row.id}`}>{row.reference}</Link><span className="sub">{row.property}</span></td><td>{row.guest}<span className="sub">{row.phone ?? ""}</span></td><td>{formatDate(row.checkIn)} → {formatDate(row.checkOut)}<span className="sub">{row.status.replace("_", " ")}</span></td><td>{row.overdue ? <StatusBadge status="overdue" label={row.paymentDueOn ? formatDate(row.paymentDueOn) : "overdue"} /> : formatDate(row.paymentDueOn)}</td><td className="num">{formatMoney(row.totalMinor, row.currency)}</td><td className="num danger-text">{formatMoney(row.balanceMinor, row.currency)}</td></tr>)}
      </tbody></table></div></section> : <div className="card"><EmptyState icon={CircleDollarSign} title="All settled" description="No active reservation has an unpaid balance." /></div>}
    </>;
  }

  const result = await load(() => listPaymentsForUser({ from, to: addDays(toInclusive, 1), propertyId: params.property || undefined, method: params.method, page }));
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const totalPages = Math.max(Math.ceil(data.total / data.pageSize), 1);
  const href = (target: number) => `/payments?${new URLSearchParams({ from, to: toInclusive, ...(params.property ? { property: params.property } : {}), ...(params.method ? { method: params.method } : {}), page: String(target) })}`;
  const exportHref = `/api/payments/export?${new URLSearchParams({ from, to: toInclusive, ...(params.property ? { property: params.property } : {}) })}`;
  return <>{header}{tabs}
    <form className="toolbar"><label className="field" style={{ flexDirection: "row", alignItems: "center" }}><span className="muted">From</span><input className="select" type="date" name="from" defaultValue={from} /></label><label className="field" style={{ flexDirection: "row", alignItems: "center" }}><span className="muted">To</span><input className="select" type="date" name="to" defaultValue={toInclusive} /></label>
      {data.properties.length > 1 ? <select className="select" name="property" defaultValue={params.property || ""} aria-label="Property"><option value="">All properties</option>{data.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</select> : null}
      <select className="select" name="method" defaultValue={params.method || "all"} aria-label="Method"><option value="all">All methods</option>{Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <button className="button button-secondary">Apply</button><a className="button button-ghost" href={exportHref}>Export CSV</a></form>
    <div className="kpi-grid">{data.totals.length ? data.totals.map((row) => [<article className="card kpi" key={`${row.currency}-in`}><span>Collected ({row.currency})</span><strong>{formatMoney(row.collectedMinor, row.currency)}</strong><small>Recorded payments</small></article>, <article className="card kpi" key={`${row.currency}-out`}><span>Refunded</span><strong>{formatMoney(row.refundedMinor, row.currency)}</strong><small>Recorded refunds</small></article>, <article className="card kpi" key={`${row.currency}-net`}><span>Net</span><strong>{formatMoney(row.netMinor, row.currency)}</strong><small>{formatDate(from)} – {formatDate(toInclusive)}</small></article>]) : <article className="card kpi"><span>Collected</span><strong>{formatMoney(0)}</strong><small>No payments in this period</small></article>}</div>
    {data.items.length ? <section className="card table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>Date</th><th>Reservation</th><th>Method</th><th>Reference</th><th>Type</th><th className="num">Amount</th></tr></thead><tbody>
      {data.items.map((row) => <tr key={row.id} style={row.status === "void" ? { opacity: 0.55 } : undefined}><td>{formatDate(row.paidOn)}</td><td><Link className="row-link" href={`/reservations/${row.reservationId}`}>{row.reservationReference}</Link><span className="sub">{row.guest} · {row.property}</span></td><td>{paymentMethods[row.method] ?? row.method}</td><td>{row.reference ?? "—"}</td><td><StatusBadge status={row.status === "void" ? "void" : row.kind} /></td><td className="num">{row.kind === "refund" ? "−" : ""}{formatMoney(row.amountMinor, row.currency)}</td></tr>)}
    </tbody></table></div></section> : <div className="card"><EmptyState icon={CircleDollarSign} title="No payments in this period" description="Payments appear here once recorded on a reservation." /></div>}
    {data.total > data.pageSize ? <nav className="pagination"><span>Page {data.page} of {totalPages}</span><div>{data.page > 1 ? <Link className="button button-secondary" href={href(data.page - 1)}>Previous</Link> : null}{data.page < totalPages ? <Link className="button button-secondary" href={href(data.page + 1)}>Next</Link> : null}</div></nav> : null}
  </>;
}
