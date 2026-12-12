import { nightsBetween, overlapNights } from "./dates";

export type ReportStay = {
  propertyId: string;
  unitId: string;
  source: string;
  status: string;
  checkIn: string;
  checkOut: string;
  totalMinor: number;
};

export type ReportMetrics = {
  availableNights: number;
  soldNights: number;
  occupancy: number;
  roomRevenueMinor: number;
  adrMinor: number;
  revparMinor: number;
  reservations: number;
  cancellations: number;
  averageStay: number;
};

const countsAsSold = (status: string) => ["TENTATIVE", "CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(status);

/**
 * Accrual view: each stay's total is spread evenly across its nights and only
 * nights inside [from, to) count, so a stay crossing month-end is split.
 */
export function computeMetrics(stays: ReportStay[], unitCount: number, from: string, to: string): ReportMetrics {
  const periodNights = nightsBetween(from, to);
  const availableNights = unitCount * periodNights;
  let soldNights = 0;
  let roomRevenueMinor = 0;
  let reservations = 0;
  let cancellations = 0;
  let stayLengths = 0;
  for (const stay of stays) {
    // Day-use stays (check-out on the check-in date) sell no night: their whole amount falls on their day.
    if (stay.checkIn === stay.checkOut) {
      if (stay.checkIn < from || stay.checkIn >= to) continue;
      if (stay.status === "CANCELLED" || stay.status === "NO_SHOW") { cancellations += 1; continue; }
      if (!countsAsSold(stay.status)) continue;
      reservations += 1;
      roomRevenueMinor += stay.totalMinor;
      continue;
    }
    const inRange = overlapNights(stay.checkIn, stay.checkOut, from, to);
    if (stay.status === "CANCELLED" || stay.status === "NO_SHOW") {
      if (inRange) cancellations += 1;
      continue;
    }
    if (!countsAsSold(stay.status) || !inRange) continue;
    const totalNights = nightsBetween(stay.checkIn, stay.checkOut) || 1;
    reservations += 1;
    soldNights += inRange;
    stayLengths += totalNights;
    roomRevenueMinor += Math.round((stay.totalMinor * inRange) / totalNights);
  }
  return {
    availableNights,
    soldNights,
    occupancy: availableNights ? soldNights / availableNights : 0,
    roomRevenueMinor,
    adrMinor: soldNights ? Math.round(roomRevenueMinor / soldNights) : 0,
    revparMinor: availableNights ? Math.round(roomRevenueMinor / availableNights) : 0,
    reservations,
    cancellations,
    averageStay: reservations ? stayLengths / reservations : 0,
  };
}

export function groupMetrics<K extends keyof ReportStay>(stays: ReportStay[], key: K, unitCounts: Record<string, number> | null, from: string, to: string) {
  const groups = new Map<string, ReportStay[]>();
  for (const stay of stays) {
    const value = String(stay[key]);
    groups.set(value, [...(groups.get(value) ?? []), stay]);
  }
  if (unitCounts) for (const id of Object.keys(unitCounts)) if (!groups.has(id)) groups.set(id, []);
  return [...groups.entries()]
    .map(([group, rows]) => ({ group, metrics: computeMetrics(rows, unitCounts?.[group] ?? 0, from, to) }))
    .sort((left, right) => right.metrics.roomRevenueMinor - left.metrics.roomRevenueMinor);
}

export function toCsv(rows: Array<Array<string | number>>) {
  const escape = (value: string | number) => {
    let text = String(value);
    // Neutralise spreadsheet formula injection.
    if (/^[=+\-@\t\r]/.test(text) && typeof value === "string") text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return rows.map((row) => row.map(escape).join(",")).join("\r\n");
}
