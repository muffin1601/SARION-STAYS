import Link from "next/link";
import { notFound } from "next/navigation";
import { Phone, Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { BookingStatusBadge, PaymentBadge, StayTypeBadge, StayWhen } from "@/components/ui/booking-bits";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { GuestForm } from "@/features/guests/guest-form";
import { load } from "@/features/shared/load";
import { getGuestForUser } from "@/lib/database/repositories/guests";
import { formatDate } from "@/lib/operations/dates";
import { formatMoney } from "@/lib/operations/money";
import { paymentStatus } from "@/lib/operations/stays";
import { paymentMethods } from "@/lib/validations/operations";

export const metadata = { title: "Guest" };

export default async function GuestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await load(() => getGuestForUser(id));
  if (result.unavailable) return <><PageHeader title="Guest" /><ModuleUnavailable state={result.unavailable} /></>;
  if (!result.data) notFound();
  const { guest, stays, payments, canEdit } = result.data;
  const currency = stays[0]?.currency ?? "INR";
  const live = stays.filter((stay) => !["cancelled", "no_show"].includes(stay.status));
  const valueMinor = live.reduce((sum, stay) => sum + stay.totalMinor, 0);
  const paidMinor = live.reduce((sum, stay) => sum + stay.paidMinor, 0);
  const owedMinor = live.reduce((sum, stay) => sum + Math.max(stay.balanceMinor, 0), 0);
  return <>
    <PageHeader crumbs={[{ label: "Guests", href: "/guests" }, { label: guest.fullName }]} title={guest.fullName} description={[guest.phone, guest.email].filter(Boolean).join(" · ") || "No contact details yet"}
      actions={<>{guest.phone ? <a className="button button-secondary" href={`tel:${guest.phone}`}><Phone size={15} />Call</a> : null}{canEdit ? <Link className="button button-primary" href={`/reservations/new?guest=${guest.id}`}><Plus size={16} />New booking</Link> : null}</>} />
    <div className="summary-strip">
      <div><span>Bookings</span><strong>{live.length}</strong></div>
      <div><span>Total value</span><strong>{formatMoney(valueMinor, currency)}</strong></div>
      <div><span>Received</span><strong className="positive-text">{formatMoney(paidMinor, currency)}</strong></div>
      <div><span>Still owed</span><strong className={owedMinor ? "danger-text" : undefined}>{formatMoney(owedMinor, currency)}</strong></div>
    </div>
    <section className="card table-card stay-history"><div className="panel tight"><h2>Bookings</h2></div>{stays.length ? <div className="table-scroll"><table className="data-table" data-nosort><thead><tr><th>Stay</th><th>Type</th><th>Status</th><th className="num">Amount</th><th className="num">Remaining</th><th>Payment</th></tr></thead><tbody>{stays.map((stay) => {
      const cancelled = ["cancelled", "no_show"].includes(stay.status);
      return <tr key={stay.id}><td><Link className="row-link" href={`/reservations/${stay.id}`}><StayWhen stay={stay} /></Link></td><td><StayTypeBadge stayType={stay.stayType} /></td><td><BookingStatusBadge status={stay.status} /></td><td className="num">{formatMoney(stay.totalMinor, stay.currency)}</td><td className={`num ${!cancelled && stay.balanceMinor > 0 ? "danger-text" : "muted"}`}>{formatMoney(Math.max(stay.balanceMinor, 0), stay.currency)}</td><td><PaymentBadge status={cancelled ? null : paymentStatus(stay.totalMinor, stay.paidMinor)} /></td></tr>;
    })}</tbody></table></div> : <p className="empty-inline panel">No bookings yet.</p>}</section>
    <section className="card table-card stay-history"><div className="panel tight"><h2>Payments</h2></div>{payments.length ? <div className="table-scroll"><table className="data-table" data-nosort><thead><tr><th>Date</th><th>For</th><th>Method</th><th>Reference</th><th className="num">Amount</th></tr></thead><tbody>{payments.map((payment) => <tr key={payment.id} className={payment.status === "void" ? "voided-row" : undefined}><td>{formatDate(payment.paidOn)}{payment.status === "void" ? <span className="sub"><StatusBadge status="void" label="Voided" /></span> : null}</td><td><Link className="row-link" href={`/reservations/${payment.reservationId}`}>{payment.stayType === "day_use" ? `Day-use ${formatDate(payment.checkIn)}` : `${formatDate(payment.checkIn)} → ${formatDate(payment.checkOut)}`}</Link></td><td>{paymentMethods[payment.method] ?? payment.method}</td><td>{payment.reference ?? "—"}</td><td className="num">{payment.kind === "refund" ? "−" : ""}{formatMoney(payment.amountMinor, payment.currency)}</td></tr>)}</tbody></table></div> : <p className="empty-inline panel">No payments yet.</p>}</section>
    <GuestForm id={guest.id} initial={guest} readOnly={!canEdit} />
  </>;
}
