import { isSectionEnabled } from "@/config/features";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Phone, Sparkles, UserRound } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { BookingStatusBadge, PaymentBadge, StayTypeBadge } from "@/components/ui/booking-bits";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { PaymentPanel, ReservationStatusActions } from "@/features/reservations/reservation-panels";
import { load } from "@/features/shared/load";
import { getReservationForUser } from "@/lib/database/repositories/reservations";
import { formatDate, formatDateTime, nightsBetween } from "@/lib/operations/dates";
import { reservationSources } from "@/lib/operations/reservations";
import { formatTime, paymentStatus, visitLength } from "@/lib/operations/stays";

export const metadata = { title: "Booking" };

export default async function ReservationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await load(() => getReservationForUser(id));
  if (result.unavailable) return <><PageHeader title="Booking" /><ModuleUnavailable state={result.unavailable} /></>;
  if (!result.data) notFound();
  const { reservation: r, guest, payments, tasks, permissions, today } = result.data;
  const tz = r.property.timezone;
  const dayUse = r.stayType === "day_use";
  const nights = nightsBetween(r.checkIn, r.checkOut);
  const live = r.status !== "cancelled" && r.status !== "no_show";
  const summary = dayUse
    ? `Day-use · ${formatDate(r.checkIn)}${r.arrivalTime && r.departureTime ? ` · ${formatTime(r.arrivalTime)} – ${formatTime(r.departureTime)}` : ""}`
    : `${formatDate(r.checkIn)} → ${formatDate(r.checkOut)} · ${nights} night${nights === 1 ? "" : "s"}`;

  return <>
    <PageHeader crumbs={[{ label: "Bookings", href: "/reservations" }, { label: guest.fullName }]} title={guest.fullName} description={summary}
      actions={<><BookingStatusBadge status={r.status} />{live ? <PaymentBadge status={paymentStatus(r.totalMinor, r.paidMinor)} /> : null}{permissions.canWrite && r.editable ? <Link className="button button-secondary" href={`/reservations/${r.id}/edit`}><Pencil size={15} />Edit</Link> : null}</>} />
    <div className="ops-grid">
      <div className="ops-stack">
        <section className="card panel">
          <div className="panel-head"><div><h2>Stay</h2><p>Booking {r.reference}{r.externalReference ? ` · portal code ${r.externalReference}` : ""}</p></div><StayTypeBadge stayType={r.stayType} /></div>
          <dl className="def-grid">
            <div><dt>{dayUse ? "Date" : "Check-in"}</dt><dd>{formatDate(r.checkIn)}{r.arrivalTime ? `, ${formatTime(r.arrivalTime)}` : ""}</dd></div>
            <div><dt>{dayUse ? "Leaves" : "Check-out"}</dt><dd>{dayUse ? (r.departureTime ? formatTime(r.departureTime) : "—") : `${formatDate(r.checkOut)}${r.departureTime ? `, ${formatTime(r.departureTime)}` : ""}`}</dd></div>
            <div><dt>Length</dt><dd>{dayUse ? visitLength(r.arrivalTime, r.departureTime) ?? "Hours not recorded" : `${nights} night${nights === 1 ? "" : "s"}`}</dd></div>
            <div><dt>Guests</dt><dd>{r.adults} adult{r.adults === 1 ? "" : "s"}{r.children ? `, ${r.children} child${r.children === 1 ? "" : "ren"}` : ""}</dd></div>
            <div><dt>Booked through</dt><dd>{reservationSources[r.source] ?? r.source}</dd></div>
            <div><dt>Added</dt><dd>{formatDateTime(r.createdAt, tz)}{r.createdBy ? ` by ${r.createdBy}` : ""}</dd></div>
            {r.checkedInAt ? <div><dt>Checked in</dt><dd>{formatDateTime(r.checkedInAt, tz)}</dd></div> : null}
            {r.checkedOutAt ? <div><dt>Checked out</dt><dd>{formatDateTime(r.checkedOutAt, tz)}</dd></div> : null}
            {r.cancelledAt ? <div><dt>{r.status === "no_show" ? "No-show recorded" : "Cancelled"}</dt><dd>{formatDateTime(r.cancelledAt, tz)}{r.cancellationReason ? ` · ${r.cancellationReason}` : ""}</dd></div> : null}
            {r.specialRequests ? <div className="wide"><dt>Guest requests</dt><dd className="plain">{r.specialRequests}</dd></div> : null}
            {r.internalNotes ? <div className="wide"><dt>Notes</dt><dd className="plain">{r.internalNotes}</dd></div> : null}
          </dl>
          {permissions.canWrite ? <div className="spaced-top"><ReservationStatusActions id={r.id} status={r.status} today={today} checkIn={r.checkIn} checkOut={r.checkOut} /></div> : null}
        </section>
        <PaymentPanel reservationId={r.id} currency={r.currency} totalMinor={r.totalMinor} paidMinor={r.paidMinor} balanceMinor={r.balanceMinor} payments={payments} today={today} canWrite={permissions.canWrite && live} canVoid={permissions.canVoid} />
      </div>
      <div className="ops-stack">
        <section className="card panel">
          <div className="panel-head"><div><h2>Guest</h2></div><Link className="text-link" href={`/guests/${guest.id}`}><UserRound size={13} style={{ verticalAlign: "-2px" }} /> History</Link></div>
          <dl className="def-grid single">
            <div><dt>Name</dt><dd>{guest.fullName}{guest.isVip ? " · VIP" : ""}</dd></div>
            <div><dt>Phone</dt><dd>{guest.phone ? <a href={`tel:${guest.phone}`}><Phone size={13} style={{ verticalAlign: "-2px" }} /> {guest.phone}</a> : "—"}</dd></div>
            {guest.email ? <div><dt>Email</dt><dd><a href={`mailto:${guest.email}`}>{guest.email}</a></dd></div> : null}
            {guest.idType || guest.idNumber ? <div><dt>ID</dt><dd>{[guest.idType, guest.idNumber].filter(Boolean).join(" · ")}</dd></div> : null}
            {guest.notes ? <div><dt>Guest notes</dt><dd className="plain">{guest.notes}</dd></div> : null}
          </dl>
        </section>
        {isSectionEnabled("housekeeping") ? <section className="card panel">
          <div className="panel-head"><div><h2>Cleaning</h2><p>A cleaning task is added for the check-out day.</p></div><Link className="text-link" href="/housekeeping"><Sparkles size={13} style={{ verticalAlign: "-2px" }} /> Housekeeping</Link></div>
          {tasks.length ? <div className="list-rows">{tasks.map((task) => <div className="list-row" key={task.id}><div><strong>{task.title}</strong><small>{formatDate(task.scheduledOn)}</small></div><StatusBadge status={task.status} /></div>)}</div> : <p className="empty-inline">No cleaning task for this booking.</p>}
        </section> : null}
      </div>
    </div>
  </>;
}
