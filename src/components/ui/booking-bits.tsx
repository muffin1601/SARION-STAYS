import { Clock, Moon } from "lucide-react";
import { formatDate, nightsBetween } from "@/lib/operations/dates";
import { formatTime, paymentStatusLabels, visitLength, type PaymentStatus } from "@/lib/operations/stays";
import { StatusBadge } from "./status-badge";

type StayFields = { stayType: string; checkIn: string; checkOut: string; arrivalTime?: string | null; departureTime?: string | null };

/** "Overnight" / "Day-use" with an icon, so the two kinds of stay are never confused. */
export function StayTypeBadge({ stayType }: { stayType: string }) {
  return stayType === "day_use"
    ? <span className="type-badge day-use"><Clock size={12} aria-hidden />Day-use</span>
    : <span className="type-badge overnight"><Moon size={12} aria-hidden />Overnight</span>;
}

const part = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));

/** "12 – 14 Dec 2026", "28 Nov – 2 Dec 2026" or, across years, both dates in full. */
export function dateRange(from: string, to: string) {
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))} – ${formatDate(to)}`;
  if (from.slice(0, 4) === to.slice(0, 4)) return `${part(from, { day: "numeric", month: "short" })} – ${formatDate(to)}`;
  return `${formatDate(from)} – ${formatDate(to)}`;
}

/** Dates (and times when known) of a stay, with its length underneath. */
export function StayWhen({ stay, extra }: { stay: StayFields; extra?: string }) {
  const arrival = formatTime(stay.arrivalTime);
  const departure = formatTime(stay.departureTime);
  if (stay.stayType === "day_use") {
    const length = visitLength(stay.arrivalTime, stay.departureTime);
    return <>{formatDate(stay.checkIn)}<span className="sub">{arrival && departure ? `${arrival} – ${departure}` : "Hours not recorded"}{length ? ` · ${length}` : ""}{extra ? ` · ${extra}` : ""}</span></>;
  }
  const nights = nightsBetween(stay.checkIn, stay.checkOut);
  return <>{dateRange(stay.checkIn, stay.checkOut)}<span className="sub">{nights} night{nights === 1 ? "" : "s"}{arrival ? ` · in ${arrival}` : ""}{departure ? ` · out ${departure}` : ""}{extra ? ` · ${extra}` : ""}</span></>;
}

export function PaymentBadge({ status }: { status: PaymentStatus | null }) {
  if (!status) return <span className="muted">—</span>;
  return <StatusBadge status={`pay_${status}`} label={paymentStatusLabels[status]} tone={status === "paid" ? "positive" : status === "partial" ? "warning" : "danger"} />;
}

/** Human labels for booking statuses. */
export const bookingStatusLabels: Record<string, string> = {
  tentative: "On hold", confirmed: "Confirmed", checked_in: "Staying", checked_out: "Completed", cancelled: "Cancelled", no_show: "No-show",
};

export function BookingStatusBadge({ status }: { status: string }) {
  return <StatusBadge status={status} label={bookingStatusLabels[status] ?? status.replaceAll("_", " ")} />;
}
