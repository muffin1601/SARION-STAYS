/**
 * Availability rules for one apartment. Pure functions: the repository fetches nearby records and asks these.
 *
 * - Overnight vs overnight: they clash when they share a night (check-out day is free for the next arrival).
 *   This matches the database's exclusion constraint.
 * - Anything involving a day-use visit is compared by clock time. Times not recorded fall back to the property's
 *   check-in / check-out times for overnight stays, and to the whole day for a day-use visit.
 * - A blocked date is closed for both overnight stays (its nights) and day-use visits (the whole date).
 */
export type StayType = "overnight" | "day_use";
export type StayLike = { stayType: string; checkIn: string; checkOut: string; arrivalTime?: string | null; departureTime?: string | null };
export type DateSpan = { startsOn: string; endsOn: string };
export type PropertyTimes = { checkInTime: string; checkOutTime: string };

const minutes = (time: string) => {
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + (mins || 0);
};
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
const at = (date: string, time: string) => dayNumber(date) * 1440 + minutes(time);

/** The stay's occupied period in minutes, using recorded times or sensible defaults. */
export function stayWindow(stay: StayLike, times: PropertyTimes): [number, number] {
  if (stay.stayType === "day_use") return [at(stay.checkIn, stay.arrivalTime || "00:00"), at(stay.checkIn, stay.departureTime || "24:00")];
  return [at(stay.checkIn, stay.arrivalTime || times.checkInTime), at(stay.checkOut, stay.departureTime || times.checkOutTime)];
}

export function staysClash(left: StayLike, right: StayLike, times: PropertyTimes) {
  if (left.stayType !== "day_use" && right.stayType !== "day_use") return left.checkIn < right.checkOut && right.checkIn < left.checkOut;
  const [leftStart, leftEnd] = stayWindow(left, times);
  const [rightStart, rightEnd] = stayWindow(right, times);
  return leftStart < rightEnd && rightStart < leftEnd;
}

export function blockClashes(stay: StayLike, block: DateSpan) {
  if (stay.stayType === "day_use") return block.startsOn <= stay.checkIn && stay.checkIn < block.endsOn;
  return stay.checkIn < block.endsOn && block.startsOn < stay.checkOut;
}

export type PaymentStatus = "paid" | "partial" | "pending";

/** Paid when nothing is owed, partially paid when something but not all was received, otherwise pending. */
export function paymentStatus(totalMinor: number, paidMinor: number): PaymentStatus {
  if (totalMinor - paidMinor <= 0) return "paid";
  return paidMinor > 0 ? "partial" : "pending";
}

export const paymentStatusLabels: Record<PaymentStatus, string> = { paid: "Paid", partial: "Partially paid", pending: "Pending" };

/** Length of a day-use visit, e.g. "4 h 30 min". */
export function visitLength(arrivalTime?: string | null, departureTime?: string | null) {
  if (!arrivalTime || !departureTime) return null;
  const total = minutes(departureTime) - minutes(arrivalTime);
  if (total <= 0) return null;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return [hours ? `${hours} h` : "", rest ? `${rest} min` : ""].filter(Boolean).join(" ");
}

/** "14:30" → "2:30 pm" */
export function formatTime(time?: string | null) {
  if (!time) return "";
  const [hours, mins] = time.split(":").map(Number);
  const suffix = hours >= 12 ? "pm" : "am";
  return `${hours % 12 || 12}:${String(mins).padStart(2, "0")} ${suffix}`;
}
