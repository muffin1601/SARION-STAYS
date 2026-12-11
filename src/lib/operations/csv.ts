/** RFC 4180-style CSV parsing plus guest column matching. Runs in the browser and in tests. */

export function detectDelimiter(text: string) {
  const firstLine = text.slice(0, text.search(/\r?\n/) === -1 ? undefined : text.search(/\r?\n/));
  const counts = [",", ";", "\t"].map((delimiter) => ({ delimiter, count: firstLine.split(delimiter).length }));
  return counts.sort((left, right) => right.count - left.count)[0].delimiter;
}

export function parseCsv(input: string, delimiter = detectDelimiter(input.replace(/^﻿/, ""))) {
  const text = input.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') { field += '"'; index += 1; } else quoted = false;
      } else field += char;
      continue;
    }
    if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += char;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.map((cells) => cells.map((cell) => cell.trim())).filter((cells) => cells.some((cell) => cell !== ""));
}

export const guestFields = {
  fullName: "Full name",
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  phone: "Phone",
  city: "City",
  country: "Country",
  address: "Address",
  idType: "ID type",
  idNumber: "ID number",
  dateOfBirth: "Date of birth",
  notes: "Notes",
  isVip: "VIP (yes/no)",
} as const;
export type GuestField = keyof typeof guestFields;
/** A column maps to a guest field, is appended to notes, or is ignored. */
export type ColumnTarget = GuestField | "extra" | "ignore";

const aliases: Record<GuestField, string[]> = {
  fullName: ["name", "fullname", "guestname", "guest", "customername", "customer", "clientname", "travellername", "travelername", "bookername", "leadguest"],
  firstName: ["firstname", "givenname", "fname"],
  lastName: ["lastname", "surname", "familyname", "lname"],
  email: ["email", "emailaddress", "emailid", "mail", "guestemail"],
  phone: ["phone", "mobile", "phonenumber", "mobilenumber", "mobileno", "phoneno", "contact", "contactnumber", "contactno", "whatsapp", "whatsappnumber", "tel", "telephone", "cell", "guestphone"],
  city: ["city", "town"],
  country: ["country", "nationality", "countryofresidence"],
  address: ["address", "streetaddress", "fulladdress", "residentialaddress"],
  idType: ["idtype", "idproof", "idprooftype", "documenttype", "proofofidentity"],
  idNumber: ["idnumber", "idno", "idproofnumber", "documentnumber", "documentno", "passportnumber", "passportno", "aadhaar", "aadhar", "aadhaarnumber"],
  dateOfBirth: ["dob", "dateofbirth", "birthdate", "birthday"],
  notes: ["notes", "note", "remarks", "remark", "comments", "comment"],
  isVip: ["vip", "isvip"],
};

const normaliseHeader = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");

export function suggestMapping(headers: string[]): ColumnTarget[] {
  const used = new Set<GuestField>();
  return headers.map((header) => {
    const key = normaliseHeader(header);
    const match = (Object.keys(aliases) as GuestField[]).find((field) => !used.has(field) && aliases[field].includes(key));
    if (match) { used.add(match); return match; }
    return key ? "extra" : "ignore";
  });
}

/** Accepts yyyy-mm-dd, dd/mm/yyyy, dd-mm-yyyy and dd.mm.yyyy (day first, as used in India). */
export function parseFlexibleDate(value: string) {
  const text = value.trim();
  let year: number, month: number, day: number;
  let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else {
    match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (!match) return null;
    [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

const truthy = (value: string) => /^(y|yes|true|1|vip)$/i.test(value.trim());

export type GuestCandidate = { row: number; data: Record<string, string> };

/** Turns parsed rows into guest records ready for validation. `row` is the 1-based spreadsheet row. */
export function buildGuestCandidates(rows: string[][], mapping: ColumnTarget[], headers: string[]): GuestCandidate[] {
  return rows.map((cells, index) => {
    const data: Record<string, string> = {};
    const extras: string[] = [];
    let first = "";
    let last = "";
    mapping.forEach((target, column) => {
      const value = (cells[column] ?? "").trim();
      if (!value || target === "ignore") return;
      if (target === "extra") extras.push(`${headers[column]}: ${value}`);
      else if (target === "firstName") first = value;
      else if (target === "lastName") last = value;
      else if (target === "dateOfBirth") {
        const parsed = parseFlexibleDate(value);
        if (parsed) data.dateOfBirth = parsed; else extras.push(`${headers[column]}: ${value}`);
      } else if (target === "isVip") { if (truthy(value)) data.isVip = "true"; }
      else if (target === "notes") data.notes = data.notes ? `${data.notes}\n${value}` : value;
      else data[target] = value;
    });
    if (!data.fullName && (first || last)) data.fullName = `${first} ${last}`.trim();
    if (extras.length) data.notes = [data.notes, ...extras].filter(Boolean).join("\n");
    return { row: index + 2, data };
  });
}

/** Comparable phone key: last 10 digits, so "+91 98765-43210" and "09876543210" match. */
export function phoneKey(value: string | null | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 6 ? digits.slice(-10) : null;
}

export function emailKey(value: string | null | undefined) {
  const email = value?.trim().toLowerCase();
  return email && email.includes("@") ? email : null;
}

export const guestTemplateCsv = "Full name,Email,Phone,City,Country,Address,ID type,ID number,Date of birth,VIP,Notes\r\nAsha Rao,asha@example.com,+91 98765 43210,Bengaluru,India,,aadhaar,XXXX-XXXX-1234,14/02/1990,yes,Stayed Dec 2025 in the Garden Suite\r\n";
