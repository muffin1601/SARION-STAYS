export type DateInterval = { startsOn: string; endsOn: string };

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

export function assertStayInterval(value: DateInterval) {
  if (!isoDate.test(value.startsOn) || !isoDate.test(value.endsOn) || value.endsOn <= value.startsOn) {
    throw new Error("Choose an end date after the start date.");
  }
  return value;
}

/** Half-open intervals: a same-day checkout and check-in do not overlap. */
export function intervalsOverlap(left: DateInterval, right: DateInterval) {
  assertStayInterval(left); assertStayInterval(right);
  return left.startsOn < right.endsOn && left.endsOn > right.startsOn;
}

export function findAvailabilityConflicts(requested: DateInterval, existing: Array<DateInterval & { id: string }>) {
  assertStayInterval(requested);
  return existing.filter((item) => intervalsOverlap(requested, item));
}

export function addDays(date: string, days: number) {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}
