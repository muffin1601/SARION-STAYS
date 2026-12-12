import Link from "next/link";
import { CircleDollarSign, Search, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { PaymentBadge, StayWhen } from "@/components/ui/booking-bits";
import { EmptyState } from "@/components/ui/empty-state";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { RecordPaymentButton } from "@/features/payments/record-payment";
import { load } from "@/features/shared/load";
import { listOutstandingForUser, listPaymentsForUser } from "@/lib/database/repositories/payments";
import { addDays, addMonths, formatDate, isIsoDate, startOfMonth, todayInZone } from "@/lib/operations/dates";
import { formatMoney } from "@/lib/operations/money";
import { paymentStatus } from "@/lib/operations/stays";
import { paymentMethods } from "@/lib/validations/operations";

export const metadata = { title: "Payments" };

type Params = { tab?: string; from?: string; to?: string; method?: string; q?: string; page?: string };

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const tab = params.tab === "received" ? "received" : "owed";
  const today = todayInZone();
  const header = <PageHeader title="Payments" description="Who still owes money, and every payment received." />;
  const tabs = <nav className="segmented" aria-label="Payment views"><Link href={`/payments${params.q ? `?q=${encodeURIComponent(params.q)}` : ""}`} className={tab === "owed" ? "active" : undefined} aria-current={tab === "owed" ? "page" : undefined}>Still owed</Link><Link href={`/payments?tab=received${params.q ? `&q=${encodeURIComponent(params.q)}` : ""}`} className={tab === "received" ? "active" : undefined} aria-current={tab === "received" ? "page" : undefined}>All payments</Link></nav>;
  const search = (extra?: React.ReactNode) => <form className="filter-bar card">
    {tab === "received" ? <input type="hidden" name="tab" value="received" /> : null}
    <label className="search-field grow"><Search size={17} /><input name="q" defaultValue={params.q} placeholder="Guest name, phone or booking code" /><span className="sr-only">Search payments</span></label>
    {extra}
    <div className="filter-actions"><button className="button button-secondary">Apply</button>{params.q || params.method || params.from || params.to ? <Link className="button button-ghost" href={tab === "received" ? "/payments?tab=received" : "/payments"}><X size={15} />Clear</Link> : null}</div>
  </form>;

  if (tab === "owed") {
    const result = await load(() => listOutstandingForUser({ search: params.q }));
    if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
    const rows = result.data;
    const owed = rows.reduce((sum, row) => sum + row.balanceMinor, 0);
    const currency = rows[0]?.currency ?? "INR";
    return <>{header}{tabs}{search()}
      <div className="summary-strip">
        <div><span>Still owed</span><strong className={owed ? "danger-text" : undefined}>{formatMoney(owed, currency)}</strong></div>
        <div><span>Bookings with a balance</span><strong>{rows.length}</strong></div>
        <div><span>Overdue</span><strong className={rows.some((row) => row.overdue) ? "danger-text" : undefined}>{rows.filter((row) => row.overdue).length}</strong></div>
      </div>
      {rows.length ? <section className="card table-card"><div className="table-scroll"><table className="data-table">
        <thead><tr><th>Guest</th><th>Stay</th><th className="num">Booking amount</th><th className="num">Received</th><th className="num">Remaining</th><th>Payment</th><th><span className="sr-only">Action</span></th></tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>
          <td><Link className="row-link" href={`/reservations/${row.id}`}>{row.guest}</Link><span className="sub">{row.phone ?? ""}</span></td>
          <td><StayWhen stay={row} extra={row.overdue ? "overdue" : undefined} /></td>
          <td className="num">{formatMoney(row.totalMinor, row.currency)}</td>
          <td className="num">{formatMoney(row.totalMinor - row.balanceMinor, row.currency)}</td>
          <td className="num danger-text">{formatMoney(row.balanceMinor, row.currency)}</td>
          <td><PaymentBadge status={paymentStatus(row.totalMinor, row.totalMinor - row.balanceMinor)} /></td>
          <td className="num"><RecordPaymentButton compact today={today} booking={{ id: row.id, guest: row.guest, label: row.stayType === "day_use" ? `Day-use ${formatDate(row.checkIn)}` : `${formatDate(row.checkIn)} → ${formatDate(row.checkOut)}`, balanceMinor: row.balanceMinor, currency: row.currency }} /></td>
        </tr>)}</tbody></table></div></section>
        : <div className="card"><EmptyState icon={CircleDollarSign} title={params.q ? "No matching balances" : "Everyone has paid"} description={params.q ? "No booking for this search has money owed." : "No booking has money still owed."} /></div>}
    </>;
  }

  const from = isIsoDate(params.from) ? params.from : startOfMonth(today);
  const toInclusive = isIsoDate(params.to) && params.to >= from ? params.to : addDays(addMonths(startOfMonth(today), 1), -1);
  const page = Math.max(Number.parseInt(params.page || "1", 10) || 1, 1);
  const result = await load(() => listPaymentsForUser({ from, to: addDays(toInclusive, 1), method: params.method, search: params.q, page }));
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const totalPages = Math.max(Math.ceil(data.total / data.pageSize), 1);
  const href = (target: number) => `/payments?${new URLSearchParams({ tab: "received", from, to: toInclusive, ...(params.method ? { method: params.method } : {}), ...(params.q ? { q: params.q } : {}), page: String(target) })}`;
  const totals = data.totals[0];
  return <>{header}{tabs}
    {search(<>
      <label className="filter-field"><span>From</span><input type="date" name="from" defaultValue={from} /></label>
      <label className="filter-field"><span>To</span><input type="date" name="to" defaultValue={toInclusive} /></label>
      <label className="filter-field"><span>Method</span><select name="method" defaultValue={params.method || "all"}><option value="all">Any</option>{Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </>)}
    <div className="summary-strip">
      <div><span>Received</span><strong className="positive-text">{formatMoney(totals?.collectedMinor ?? 0, totals?.currency)}</strong></div>
      <div><span>Refunded</span><strong>{formatMoney(totals?.refundedMinor ?? 0, totals?.currency)}</strong></div>
      <div><span>Net</span><strong>{formatMoney(totals?.netMinor ?? 0, totals?.currency)}</strong></div>
      <div><span>Period</span><strong className="small">{formatDate(from)} – {formatDate(toInclusive)}</strong></div>
    </div>
    {data.items.length ? <section className="card table-card"><div className="table-scroll"><table className="data-table" data-nosort>
      <thead><tr><th>Date</th><th>Guest</th><th>Method</th><th>Reference</th><th>Type</th><th className="num">Amount</th></tr></thead>
      <tbody>{data.items.map((row) => <tr key={row.id} className={row.status === "void" ? "voided-row" : undefined}>
        <td>{formatDate(row.paidOn)}</td>
        <td><Link className="row-link" href={`/reservations/${row.reservationId}`}>{row.guest}</Link><span className="sub">{row.stayType === "day_use" ? `Day-use ${formatDate(row.checkIn)}` : `${formatDate(row.checkIn)} → ${formatDate(row.checkOut)}`}</span></td>
        <td>{paymentMethods[row.method] ?? row.method}</td>
        <td>{row.reference ?? "—"}{row.notes ? <span className="sub">{row.notes.length > 60 ? `${row.notes.slice(0, 60)}…` : row.notes}</span> : null}</td>
        <td><StatusBadge status={row.status === "void" ? "void" : row.kind} label={row.status === "void" ? "Voided" : row.kind === "refund" ? "Refund" : "Payment"} /></td>
        <td className="num">{row.kind === "refund" ? "−" : ""}{formatMoney(row.amountMinor, row.currency)}</td>
      </tr>)}</tbody></table></div></section>
      : <div className="card"><EmptyState icon={CircleDollarSign} title="No payments in this period" description="Change the dates, or record a payment from a booking." /></div>}
    {data.total > data.pageSize ? <nav className="pagination"><span>Page {data.page} of {totalPages}</span><div>{data.page > 1 ? <Link className="button button-secondary" href={href(data.page - 1)}>Previous</Link> : null}{data.page < totalPages ? <Link className="button button-secondary" href={href(data.page + 1)}>Next</Link> : null}</div></nav> : null}
  </>;
}
