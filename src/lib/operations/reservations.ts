export const reservationStatuses = ["tentative", "confirmed", "checked_in", "checked_out", "cancelled", "no_show"] as const;
export type ReservationStatusValue = (typeof reservationStatuses)[number];
export type ReservationAction = "confirm" | "check_in" | "check_out" | "cancel" | "no_show";

export const reservationSources: Record<string, string> = {
  direct: "Direct",
  phone: "Phone",
  walk_in: "Walk-in",
  website: "Website",
  whatsapp: "WhatsApp",
  airbnb: "Airbnb",
  booking_com: "Booking.com",
  agoda: "Agoda",
  makemytrip: "MakeMyTrip",
  expedia: "Expedia",
  other: "Other",
};

/** Statuses that hold inventory. Matches the database exclusion constraint. */
export const occupyingStatuses = ["TENTATIVE", "CONFIRMED", "CHECKED_IN"] as const;

const transitions: Record<ReservationAction, { from: ReservationStatusValue[]; to: ReservationStatusValue }> = {
  confirm: { from: ["tentative"], to: "confirmed" },
  check_in: { from: ["confirmed"], to: "checked_in" },
  check_out: { from: ["checked_in"], to: "checked_out" },
  cancel: { from: ["tentative", "confirmed"], to: "cancelled" },
  no_show: { from: ["confirmed", "tentative"], to: "no_show" },
};

export function nextReservationStatus(current: ReservationStatusValue, action: ReservationAction, context: { today: string; checkIn: string }) {
  const rule = transitions[action];
  if (!rule || !rule.from.includes(current)) throw new Error(`A ${current.replace("_", " ")} reservation cannot be changed with "${action.replace("_", " ")}".`);
  if (action === "check_in" && context.today < context.checkIn) throw new Error("Guests can be checked in on or after the arrival date.");
  if (action === "no_show" && context.today < context.checkIn) throw new Error("A no-show can only be recorded on or after the arrival date.");
  return rule.to;
}

export function allowedReservationActions(current: ReservationStatusValue) {
  return (Object.keys(transitions) as ReservationAction[]).filter((action) => transitions[action].from.includes(current));
}

export const isEditableReservation = (status: ReservationStatusValue) => status === "tentative" || status === "confirmed" || status === "checked_in";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** `randomIndex` must return a uniform integer in [0, max); pass crypto.randomInt on the server. */
export function generateReservationReference(randomIndex: (max: number) => number) {
  let code = "";
  for (let index = 0; index < 6; index += 1) code += alphabet[randomIndex(alphabet.length)];
  return `SS-${code}`;
}

/** Detects the PostgreSQL exclusion-constraint violation raised for overlapping stays. */
export function isOverlapViolation(error: unknown) {
  const seen = new Set<unknown>();
  const visit = (value: unknown, depth: number): boolean => {
    if (!value || depth > 4 || seen.has(value)) return false;
    seen.add(value);
    if (typeof value === "string") return /23P01|no_overlap|exclusion constraint|conflicting key value/i.test(value);
    if (typeof value !== "object") return false;
    const record = value as Record<string, unknown>;
    return ["message", "code", "originalCode", "kind", "constraint"].some((key) => visit(record[key], depth + 1))
      || ["cause", "meta"].some((key) => visit(record[key], depth + 1));
  };
  return visit(error, 0);
}

export function isUniqueViolation(error: unknown, fragment?: string) {
  const record = (error ?? {}) as { code?: string; message?: string; meta?: unknown };
  if (record.code !== "P2002") return false;
  return !fragment || JSON.stringify(record.meta ?? record.message ?? "").includes(fragment);
}
