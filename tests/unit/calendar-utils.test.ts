import { describe, expect, it, vi } from "vitest";
import { assertStayInterval, findAvailabilityConflicts, intervalsOverlap } from "@/lib/calendar/availability";
import { createAvailabilityIcal, parseIcalEvents } from "@/lib/calendar/ical";
import { fetchRemoteIcal, isBlockedRemoteAddress, validateRemoteIcalUrl } from "@/lib/calendar/safe-fetch";

describe("calendar availability intervals",()=>{
  it("uses checkout-exclusive date ranges",()=>{expect(intervalsOverlap({startsOn:"2026-10-01",endsOn:"2026-10-03"},{startsOn:"2026-10-03",endsOn:"2026-10-05"})).toBe(false);expect(intervalsOverlap({startsOn:"2026-10-01",endsOn:"2026-10-04"},{startsOn:"2026-10-03",endsOn:"2026-10-05"})).toBe(true)});
  it("rejects zero-length and inverted ranges",()=>{expect(()=>assertStayInterval({startsOn:"2026-10-03",endsOn:"2026-10-03"})).toThrow();expect(findAvailabilityConflicts({startsOn:"2026-10-02",endsOn:"2026-10-04"},[{id:"a",startsOn:"2026-10-01",endsOn:"2026-10-03"}])).toHaveLength(1)});
});

describe("iCalendar handling",()=>{
  it("parses folded and escaped VEVENT fields",()=>{const events=parseIcalEvents("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:feed-1\r\nDTSTART;VALUE=DATE:20261010\r\nDTEND;VALUE=DATE:20261012\r\nSUMMARY:Owner\\, maintenance\r\n continued\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n");expect(events).toEqual([expect.objectContaining({uid:"feed-1",startsOn:"2026-10-10",endsOn:"2026-10-12",summary:"Owner, maintenancecontinued"})])});
  it("preserves date-only half-open boundaries and cancellation",()=>{const events=parseIcalEvents("BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:cancelled\nDTSTART;VALUE=DATE:20261010\nDTEND;VALUE=DATE:20261011\nSTATUS:CANCELLED\nEND:VEVENT\nEND:VCALENDAR");expect(events[0]).toMatchObject({cancelled:true,startsOn:"2026-10-10",endsOn:"2026-10-11"});expect(createAvailabilityIcal([{uid:"safe",startsOn:"2026-10-10",endsOn:"2026-10-11",summary:"Guest, private"}])).toContain("SUMMARY:Guest\\, private")});
  it("normalises timestamp events and duplicate upstream identifiers",()=>{const events=parseIcalEvents("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:duplicate\r\nDTSTART:20260328T230000Z\r\nDTEND:20260329T010000Z\r\nSUMMARY:Earlier\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nUID:duplicate\r\nDTSTART:20260329T230000Z\r\nDTEND:20260330T010000Z\r\nSUMMARY:Latest\r\nEND:VEVENT\r\nEND:VCALENDAR");expect(events).toEqual([expect.objectContaining({uid:"duplicate",startsOn:"2026-03-29",endsOn:"2026-03-30",summary:"Latest"})])});
  it("rejects malformed or oversized calendar payloads",()=>{expect(()=>parseIcalEvents("not a calendar")).toThrow();expect(()=>parseIcalEvents("x".repeat(1_000_001))).toThrow("1 MB")});
});

describe("calendar feed URL guard",()=>{
  it("rejects credential-bearing, non-HTTPS, and loopback destinations",async()=>{await expect(validateRemoteIcalUrl("http://example.com/feed.ics")).rejects.toThrow();await expect(validateRemoteIcalUrl("https://user:pass@example.com/feed.ics")).rejects.toThrow();await expect(validateRemoteIcalUrl("https://127.0.0.1/feed.ics")).rejects.toThrow();});
  it("recognises private, link-local, multicast, and loopback address ranges",()=>{for(const address of ["10.0.0.1","127.0.0.1","169.254.1.1","172.16.0.1","192.168.0.1","224.0.0.1","::1","fc00::1","fe80::1"])expect(isBlockedRemoteAddress(address)).toBe(true);expect(isBlockedRemoteAddress("8.8.8.8")).toBe(false)});
  it("rechecks redirect destinations and rejects private redirects",async()=>{const request=vi.fn().mockResolvedValue(new Response(null,{status:302,headers:{location:"https://private.test/feed.ics"}}));const resolver=async(hostname:string)=>[{address:hostname==="private.test"?"127.0.0.1":"8.8.8.8"}];await expect(fetchRemoteIcal("https://public.test/feed.ics",{resolver,request:request as typeof fetch})).rejects.toThrow("not allowed");expect(request).toHaveBeenCalledTimes(1)});
  it("rejects oversized responses before reading their body",async()=>{const request=vi.fn().mockResolvedValue(new Response("ignored",{status:200,headers:{"content-length":"1000001"}}));const resolver=async()=>[{address:"8.8.8.8"}];await expect(fetchRemoteIcal("https://public.test/feed.ics",{resolver,request:request as typeof fetch})).rejects.toThrow("1 MB")});
});
