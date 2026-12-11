import ICAL from "ical.js";
import { addDays } from "./availability";

export type ParsedIcalEvent = { uid: string; summary: string | null; startsOn: string; endsOn: string; cancelled: boolean; updatedAt: Date | null };

function toDateOnly(value: ICAL.Time) {
  return `${String(value.year).padStart(4,"0")}-${String(value.month).padStart(2,"0")}-${String(value.day).padStart(2,"0")}`;
}

export function parseIcalEvents(payload: string, limit = 2_000): ParsedIcalEvent[] {
  if (Buffer.byteLength(payload, "utf8") > 1_000_000) throw new Error("Calendar feed exceeds the 1 MB limit.");
  const root = new ICAL.Component(ICAL.parse(payload));
  const events = root.getAllSubcomponents("vevent");
  if (events.length > limit) throw new Error("Calendar feed exceeds the event limit.");
  const byUid = new Map<string, ParsedIcalEvent>();
  for (const component of events) {
    const event = new ICAL.Event(component);
    const uid = event.uid?.trim();
    const start = event.startDate;
    if (!uid || !start) continue;
    const startsOn = toDateOnly(start);
    const rawEnd = event.endDate;
    const endsOn = rawEnd ? toDateOnly(rawEnd) : addDays(startsOn, 1);
    if (endsOn <= startsOn) continue;
    const stamp = (component.getFirstPropertyValue("last-modified") ?? component.getFirstPropertyValue("dtstamp")) as ICAL.Time | null;
    byUid.set(uid, { uid, summary: event.summary?.trim().slice(0, 240) || null, startsOn, endsOn, cancelled: component.getFirstPropertyValue("status") === "CANCELLED", updatedAt: stamp ? new Date(stamp.toUnixTime() * 1000) : null });
  }
  return [...byUid.values()];
}

function escapeIcal(value: string) { return value.replaceAll("\\", "\\\\").replaceAll(";", "\\;").replaceAll(",", "\\,").replaceAll("\n", "\\n"); }
function fold(line: string) { const result: string[]=[]; let rest=line; while(rest.length>75){result.push(rest.slice(0,75));rest=` ${rest.slice(75)}`;} result.push(rest); return result.join("\r\n"); }

export function createAvailabilityIcal(events: Array<{ uid: string; startsOn: string; endsOn: string; summary?: string | null }>) {
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Sarion Stays//Availability//EN","CALSCALE:GREGORIAN"];
  for(const event of events){lines.push("BEGIN:VEVENT",fold(`UID:${escapeIcal(event.uid)}`),`DTSTART;VALUE=DATE:${event.startsOn.replaceAll("-","")}`,`DTEND;VALUE=DATE:${event.endsOn.replaceAll("-","")}`,fold(`SUMMARY:${escapeIcal(event.summary || "Unavailable")}`),"END:VEVENT");}
  lines.push("END:VCALENDAR"); return `${lines.join("\r\n")}\r\n`;
}
