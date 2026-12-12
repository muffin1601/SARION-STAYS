import { describe, expect, it } from "vitest";
import { buildGuestCandidates, detectDelimiter, emailKey, guestTemplateCsv, parseCsv, parseFlexibleDate, phoneKey, suggestMapping } from "@/lib/operations/csv";
import { visibleHrefs } from "@/config/navigation";
import { guestSchema } from "@/lib/validations/operations";

describe("CSV parsing", () => {
  it("handles BOM, quotes, embedded commas/newlines and CRLF", () => {
    const rows = parseCsv('\uFEFFName,Notes\r\n"Rao, Asha","Line one\nLine ""two"""\r\nRavi,\r\n\r\n');
    expect(rows).toEqual([["Name", "Notes"], ["Rao, Asha", 'Line one\nLine "two"'], ["Ravi", ""]]);
  });
  it("detects semicolon and tab exports", () => {
    expect(detectDelimiter("Name;Phone;Email\nA;1;x")).toBe(";");
    expect(parseCsv("Name\tPhone\nAsha\t123")).toEqual([["Name", "Phone"], ["Asha", "123"]]);
  });
});

describe("guest column matching", () => {
  it("recognises common header names and keeps unknown columns as notes", () => {
    const headers = ["Guest Name", "Mobile No.", "E-mail", "DOB", "Room", "Check-in date"];
    const mapping = suggestMapping(headers);
    expect(mapping).toEqual(["fullName", "phone", "email", "dateOfBirth", "extra", "extra"]);
    const [candidate] = buildGuestCandidates([["Asha Rao", "+91 98765 43210", "Asha@Example.com", "14/02/1990", "Garden Suite", "2025-12-20"]], mapping, headers);
    expect(candidate.row).toBe(2);
    expect(candidate.data).toMatchObject({ fullName: "Asha Rao", phone: "+91 98765 43210", dateOfBirth: "1990-02-14" });
    expect(candidate.data.notes).toBe("Room: Garden Suite\nCheck-in date: 2025-12-20");
    expect(guestSchema.safeParse(candidate.data).success).toBe(true);
  });
  it("joins first and last names", () => {
    const headers = ["First Name", "Last Name"];
    expect(buildGuestCandidates([["Ravi", "Kumar"]], suggestMapping(headers), headers)[0].data.fullName).toBe("Ravi Kumar");
  });
  it("parses the downloadable template into a valid guest", () => {
    const [headers, ...rows] = parseCsv(guestTemplateCsv);
    const [candidate] = buildGuestCandidates(rows, suggestMapping(headers), headers);
    expect(candidate.data.isVip).toBe("true");
    expect(guestSchema.safeParse(candidate.data).success).toBe(true);
  });
  it("rejects impossible dates and keeps them as notes instead", () => {
    expect(parseFlexibleDate("31/02/2020")).toBeNull();
    expect(parseFlexibleDate("2020-2-3")).toBe("2020-02-03");
  });
  it("matches duplicates by normalised phone and email", () => {
    expect(phoneKey("+91 98765-43210")).toBe(phoneKey("09876543210"));
    expect(emailKey(" Asha@Example.COM ")).toBe("asha@example.com");
    expect(phoneKey("12")).toBeNull();
  });
});

describe("simplified workspace", () => {
  it("shows only the host's sections", () => {
    expect(visibleHrefs(null)).toEqual(["/dashboard", "/calendar", "/reservations", "/guests", "/payments", "/housekeeping", "/settings"]);
  });
});
