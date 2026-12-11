/** Date-only values are ISO strings (yyyy-mm-dd) stored as UTC midnight. */
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export const isIsoDate = (value: string | null | undefined): value is string => Boolean(value && isoDate.test(value));

export const dateOnly = (value: string) => new Date(`${value}T00:00:00.000Z`);
export const toIsoDate = (value: Date) => value.toISOString().slice(0, 10);
export const optionalIsoDate = (value: Date | null | undefined) => (value ? toIsoDate(value) : null);

export function addDays(date: string, days: number) {
  const parsed = dateOnly(date);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return toIsoDate(parsed);
}

export function nightsBetween(startsOn: string, endsOn: string) {
  return Math.max(Math.round((dateOnly(endsOn).getTime() - dateOnly(startsOn).getTime()) / 86_400_000), 0);
}

/** Nights of a half-open stay [checkIn, checkOut) falling inside [from, to). */
export function overlapNights(checkIn: string, checkOut: string, from: string, to: string) {
  const start = checkIn > from ? checkIn : from;
  const end = checkOut < to ? checkOut : to;
  return end > start ? nightsBetween(start, end) : 0;
}

/** Calendar date in an IANA timezone, e.g. today for the property. */
export function todayInZone(timeZone = "Asia/Kolkata", now = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return toIsoDate(now);
  }
}

function zoneOffsetMs(timeZone: string, at: Date) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - at.getTime();
}

/** Converts a wall-clock date/time in a timezone to the UTC instant. */
export function zonedDateTimeToUtc(date: string, time: string, timeZone = "Asia/Kolkata") {
  const naive = new Date(`${date}T${time.length === 5 ? `${time}:00` : time}.000Z`);
  try {
    const first = naive.getTime() - zoneOffsetMs(timeZone, naive);
    const corrected = naive.getTime() - zoneOffsetMs(timeZone, new Date(first));
    return new Date(corrected);
  } catch {
    return naive;
  }
}

export function startOfMonth(date: string) {
  return `${date.slice(0, 7)}-01`;
}

export function addMonths(date: string, months: number) {
  const parsed = dateOnly(date);
  parsed.setUTCMonth(parsed.getUTCMonth() + months);
  return toIsoDate(parsed);
}

export function formatDate(value: string | null | undefined, locale = "en-IN") {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(dateOnly(value));
}

export function formatDateTime(value: string | Date | null | undefined, timeZone = "Asia/Kolkata", locale = "en-IN") {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value));
  } catch {
    return new Date(value).toISOString();
  }
}
