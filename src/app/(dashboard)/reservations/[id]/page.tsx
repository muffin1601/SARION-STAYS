import { isSectionEnabled } from "@/config/features";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, Pencil, Sparkles, UserRound } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { PaymentPanel, ReservationStatusActions } from "@/features/reservations/reservation-panels";
import { load } from "@/features/shared/load";
import { getReservationForUser } from "@/lib/database/repositories/reservations";
import { formatDate, formatDateTime, nightsBetween } from "@/lib/operations/dates";
import { reservationSources } from "@/lib/operations/reservations";

export const metadata = { title: "Reservation" };

export default async function ReservationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await load(() => getReservationForUser(id));
  if (result.unavailable) return <><PageHeader title="Reservation" /><ModuleUnavailable state={result.unavailable} /></>;
  if (!result.data) notFound();
  const { reservation: r, guest, payments, reminders, tasks, permissions, today } = result.data;
  const tz = r.property.timezone;
  return <>
    <PageHeader crumbs={[{ label: "Bookings", href: "/reservations" }, { label: r.reference }]} title={`${r.reference} · ${guest.fullName}`} description={r.property.name} actions={<><StatusBadge status={r.status} />{permissions.canWrite && r.editable ? <Link className="button button-secondary" href={`/reservations/${r.id}/edit`}><Pencil size={15} />Edit</Link> : null}</>} />
    <div className="ops-grid">
      <div className="ops-stack">
        <section className="card panel">
          <div className="panel-head"><div><h2>Stay</h2><p>Check-in from {r.property.checkInTime} · check-out by {r.property.checkOutTime} (property time)</p></div></div>
          <dl className="def-grid">
            <div><dt>Arrival</dt><dd>{formatDate(r.checkIn)}</dd></div>
            <div><dt>Departure</dt><dd>{formatDate(r.checkOut)}</dd></div>
            <div><dt>Nights</dt><dd>{nightsBetween(r.checkIn, r.checkOut)}</dd></div>
            <div><dt>Guests</dt><dd>{r.adults} adult{r.adults === 1 ? "" : "s"}{r.children ? `, ${r.children} child${r.children === 1 ? "" : "ren"}` : ""}</dd></div>
            <div><dt>Source</dt><dd>{reservationSources[r.source] ?? r.source}{r.externalReference ? ` · ${r.externalReference}` : ""}</dd></div>
            <div><dt>Created</dt><dd>{formatDateTime(r.createdAt, tz)}{r.createdBy ? ` by ${r.createdBy}` : ""}</dd></div>
            {r.checkedInAt ? <div><dt>Checked in</dt><dd>{formatDateTime(r.checkedInAt, tz)}</dd></div> : null}
            {r.checkedOutAt ? <div><dt>Checked out</dt><dd>{formatDateTime(r.checkedOutAt, tz)}</dd></div> : null}
            {r.cancelledAt ? <div><dt>{r.status === "no_show" ? "No-show recorded" : "Cancelled"}</dt><dd>{formatDateTime(r.cancelledAt, tz)}{r.cancellationReason ? ` · ${r.cancellationReason}` : ""}</dd></div> : null}
            {r.enquiry && isSectionEnabled("enquiries") ? <div><dt>From enquiry</dt><dd><Link className="text-link" href={`/enquiries/${r.enquiry.id}`}>View enquiry</Link></dd></div> : null}
            {r.specialRequests ? <div className="wide"><dt>Guest requests</dt><dd className="plain">{r.specialRequests}</dd></div> : null}
            {r.internalNotes ? <div className="wide"><dt>Internal notes</dt><dd className="plain">{r.internalNotes}</dd></div> : null}
          </dl>
          {permissions.canWrite ? <div className="spaced-top"><ReservationStatusActions id={r.id} status={r.status} today={today} checkIn={r.checkIn} checkOut={r.checkOut} /></div> : null}
        </section>
        <PaymentPanel reservationId={r.id} currency={r.currency} totalMinor={r.totalMinor} paidMinor={r.paidMinor} balanceMinor={r.balanceMinor} payments={payments} today={today} canWrite={permissions.canWrite} canVoid={permissions.canVoid} />
      </div>
      <div className="ops-stack">
        <section className="card panel">
          <div className="panel-head"><div><h2>Guest</h2></div><Link className="text-link" href={`/guests/${guest.id}`}><UserRound size={13} style={{ verticalAlign: "-2px" }} /> Profile</Link></div>
          <dl className="def-grid single">
            <div><dt>Name</dt><dd>{guest.fullName}{guest.isVip ? " · VIP" : ""}</dd></div>
            <div><dt>Phone</dt><dd>{guest.phone ? <a href={`tel:${guest.phone}`}>{guest.phone}</a> : "—"}</dd></div>
            <div><dt>Email</dt><dd>{guest.email ? <a href={`mailto:${guest.email}`}>{guest.email}</a> : "—"}</dd></div>
            {guest.idType || guest.idNumber ? <div><dt>ID</dt><dd>{[guest.idType, guest.idNumber].filter(Boolean).join(" · ")}</dd></div> : null}
            {guest.notes ? <div><dt>Guest notes</dt><dd className="plain">{guest.notes}</dd></div> : null}
          </dl>
        </section>
        {isSectionEnabled("reminders") ? <>
        <section className="card panel">
          <div className="panel-head"><div><h2>Reminders</h2><p>Created automatically for arrival prep and balances.</p></div><Link className="text-link" href="/reminders"><CalendarClock size={13} style={{ verticalAlign: "-2px" }} /> All</Link></div>
          {reminders.length ? <div className="list-rows">{reminders.map((item) => <div className="list-row" key={item.id}><div><strong>{item.title}</strong><small>{formatDateTime(item.dueAt, tz)}</small></div><StatusBadge status={item.status} /></div>)}</div> : <p className="empty-inline">No reminders.</p>}
        </section>
        </> : null}
        {isSectionEnabled("housekeeping") ? <>
        <section className="card panel">
          <div className="panel-head"><div><h2>Housekeeping</h2><p>The turnover follows the departure date.</p></div><Link className="text-link" href="/housekeeping"><Sparkles size={13} style={{ verticalAlign: "-2px" }} /> Board</Link></div>
          {tasks.length ? <div className="list-rows">{tasks.map((task) => <div className="list-row" key={task.id}><div><strong>{task.title}</strong><small>{formatDate(task.scheduledOn)}</small></div><StatusBadge status={task.status} /></div>)}</div> : <p className="empty-inline">No tasks.</p>}
        </section>
        </> : null}
      </div>
    </div>
  </>;
}
