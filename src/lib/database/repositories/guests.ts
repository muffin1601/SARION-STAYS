import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma/client";
import { optionalIsoDate, dateOnly, toIsoDate } from "@/lib/operations/dates";
import { balanceMinor, toMinor } from "@/lib/operations/money";
import { guestSchema, type GuestInput } from "@/lib/validations/operations";
import { emailKey, phoneKey } from "@/lib/operations/csv";
import { writeAudit } from "./audit";
import { requireScopedAccess, type ScopedContext } from "./scope";

/** Scoped roles see guests they created or who stayed/enquired at their properties. */
export function guestVisibility(context: ScopedContext): Prisma.GuestWhereInput {
  const base = { organisationId: context.organisationId };
  if (!context.propertyIds) return base;
  return {
    ...base,
    OR: [
      { createdById: context.userId },
      { reservations: { some: { propertyId: { in: context.propertyIds } } } },
      { enquiries: { some: { OR: [{ propertyId: null }, { propertyId: { in: context.propertyIds } }] } } },
    ],
  };
}

type GuestFields = Pick<GuestInput, "fullName" | "isVip" | "marketingOptIn"> & Partial<GuestInput>;

const guestData = (input: GuestFields) => ({
  fullName: input.fullName,
  email: input.email?.toLowerCase() ?? null,
  phone: input.phone ?? null,
  country: input.country ?? null,
  city: input.city ?? null,
  address: input.address ?? null,
  idType: input.idType ?? null,
  idNumber: input.idNumber ?? null,
  dateOfBirth: input.dateOfBirth ? dateOnly(input.dateOfBirth) : null,
  notes: input.notes ?? null,
  isVip: input.isVip,
  marketingOptIn: input.marketingOptIn,
});

function searchClause(search?: string): Prisma.GuestWhereInput {
  const term = search?.trim();
  if (!term) return {};
  return { AND: [{ OR: [
    { fullName: { contains: term, mode: "insensitive" } },
    { email: { contains: term, mode: "insensitive" } },
    { phone: { contains: term } },
  ] }] };
}

export async function listGuestsForUser(input: { search?: string; page?: number }) {
  const context = await requireScopedAccess("guests.read");
  const prisma = getPrisma();
  const pageSize = 25;
  const page = Math.max(input.page ?? 1, 1);
  const where: Prisma.GuestWhereInput = { AND: [guestVisibility(context), searchClause(input.search)] };
  const [rows, total] = await prisma.$transaction([
    prisma.guest.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, fullName: true, email: true, phone: true, city: true, country: true, isVip: true, notes: true, _count: { select: { reservations: true } }, reservations: { orderBy: { checkIn: "desc" }, take: 1, select: { checkIn: true } } },
    }),
    prisma.guest.count({ where }),
  ]);
  return {
    total, page, pageSize,
    items: rows.map((row) => ({ id: row.id, fullName: row.fullName, email: row.email, phone: row.phone, location: [row.city, row.country].filter(Boolean).join(", "), isVip: row.isVip, notesPreview: row.notes ? (row.notes.length > 80 ? `${row.notes.slice(0, 80)}…` : row.notes) : "", stays: row._count.reservations, lastStay: row.reservations[0] ? toIsoDate(row.reservations[0].checkIn) : null })),
  };
}

export async function searchGuestsForUser(search: string) {
  const context = await requireScopedAccess("guests.read");
  if (search.trim().length < 2) return [];
  const rows = await getPrisma().guest.findMany({ where: { AND: [guestVisibility(context), searchClause(search)] }, orderBy: { updatedAt: "desc" }, take: 8, select: { id: true, fullName: true, email: true, phone: true, isVip: true } });
  return rows;
}

export async function getGuestForUser(id: string) {
  const context = await requireScopedAccess("guests.read");
  const guest = await getPrisma().guest.findFirst({
    where: { AND: [{ id }, guestVisibility(context)] },
    include: {
      reservations: {
        where: context.propertyIds ? { propertyId: { in: context.propertyIds } } : {},
        orderBy: { checkIn: "desc" },
        take: 50,
        select: { id: true, reference: true, status: true, checkIn: true, checkOut: true, totalAmount: true, currency: true, property: { select: { name: true } }, unit: { select: { name: true } }, payments: { select: { kind: true, status: true, amount: true } } },
      },
      enquiries: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, status: true, createdAt: true, checkIn: true, checkOut: true } },
    },
  });
  if (!guest) return null;
  const stays = guest.reservations.map((row) => ({ id: row.id, reference: row.reference, status: row.status.toLowerCase(), checkIn: toIsoDate(row.checkIn), checkOut: toIsoDate(row.checkOut), property: row.property.name, unit: row.unit.name, currency: row.currency, totalMinor: toMinor(row.totalAmount), balanceMinor: balanceMinor(row.totalAmount, row.payments) }));
  return {
    canEdit: context.role !== "HOUSEKEEPING",
    guest: { id: guest.id, fullName: guest.fullName, email: guest.email, phone: guest.phone, country: guest.country, city: guest.city, address: guest.address, idType: guest.idType, idNumber: guest.idNumber, dateOfBirth: optionalIsoDate(guest.dateOfBirth), notes: guest.notes, isVip: guest.isVip, marketingOptIn: guest.marketingOptIn, createdAt: guest.createdAt.toISOString() },
    stays,
    enquiries: guest.enquiries.map((row) => ({ id: row.id, status: row.status.toLowerCase(), createdAt: row.createdAt.toISOString(), checkIn: optionalIsoDate(row.checkIn), checkOut: optionalIsoDate(row.checkOut) })),
    lifetimeMinor: stays.filter((stay) => !["cancelled", "no_show"].includes(stay.status)).reduce((sum, stay) => sum + stay.totalMinor, 0),
  };
}

export async function createGuestWithin(tx: Prisma.TransactionClient, context: ScopedContext, input: GuestFields) {
  const guest = await tx.guest.create({ data: { organisationId: context.organisationId, createdById: context.userId, ...guestData(input) }, select: { id: true } });
  await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "guest.created", entityType: "guest", entityId: guest.id });
  return guest;
}

export async function createGuestForUser(input: GuestInput) {
  const context = await requireScopedAccess("guests.write");
  return getPrisma().$transaction((tx) => createGuestWithin(tx, context, input));
}

export async function updateGuestForUser(id: string, input: GuestInput) {
  const context = await requireScopedAccess("guests.write");
  const prisma = getPrisma();
  const visible = await prisma.guest.findFirst({ where: { AND: [{ id }, guestVisibility(context)] }, select: { id: true } });
  if (!visible) throw new Error("Guest not found.");
  return prisma.$transaction(async (tx) => {
    await tx.guest.update({ where: { id }, data: guestData(input) });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "guest.updated", entityType: "guest", entityId: id });
    return { id };
  });
}

export type GuestImportResult = { created: number; updated: number; unchanged: number; errors: Array<{ row: number; message: string }> };

function normaliseIdType(value?: string) {
  if (!value) return undefined;
  const text = value.toLowerCase();
  if (/aadh|adhar/.test(text)) return "aadhaar";
  if (/pass/.test(text)) return "passport";
  if (/driv|licen/.test(text)) return "driving_licence";
  if (/voter|epic/.test(text)) return "voter_id";
  return "other";
}

/**
 * Imports one batch of CSV rows. Existing guests are matched by email or phone
 * (last 10 digits); for a match only blank fields are filled and new notes are
 * appended, so re-importing the same file is safe and never overwrites edits.
 */
export async function importGuestsForUser(rows: Array<{ row: number; data: unknown }>): Promise<GuestImportResult> {
  const context = await requireScopedAccess("guests.write");
  const result: GuestImportResult = { created: 0, updated: 0, unchanged: 0, errors: [] };
  const prisma = getPrisma();

  const existing = await prisma.guest.findMany({ where: { organisationId: context.organisationId }, select: { id: true, fullName: true, email: true, phone: true, country: true, city: true, address: true, idType: true, idNumber: true, dateOfBirth: true, notes: true, isVip: true } });
  type Existing = (typeof existing)[number];
  const byEmail = new Map<string, Existing>();
  const byPhone = new Map<string, Existing>();
  const index = (guest: Existing) => {
    const email = emailKey(guest.email); if (email) byEmail.set(email, guest);
    const phone = phoneKey(guest.phone); if (phone) byPhone.set(phone, guest);
  };
  existing.forEach(index);

  await prisma.$transaction(async (tx) => {
    for (const item of rows) {
      const parsed = guestSchema.safeParse(item.data);
      if (!parsed.success) { result.errors.push({ row: item.row, message: parsed.error.issues[0]?.message ?? "Invalid row." }); continue; }
      const input = { ...parsed.data, idType: normaliseIdType(parsed.data.idType) };
      const match = (emailKey(input.email) && byEmail.get(emailKey(input.email)!)) || (phoneKey(input.phone) && byPhone.get(phoneKey(input.phone)!)) || null;
      if (!match) {
        const created = await tx.guest.create({ data: { organisationId: context.organisationId, createdById: context.userId, ...guestData(input) }, select: { id: true, fullName: true, email: true, phone: true, country: true, city: true, address: true, idType: true, idNumber: true, dateOfBirth: true, notes: true, isVip: true } });
        index(created);
        result.created += 1;
        continue;
      }
      const fill: Prisma.GuestUpdateInput = {};
      if (!match.email && input.email) fill.email = input.email.toLowerCase();
      if (!match.phone && input.phone) fill.phone = input.phone;
      if (!match.country && input.country) fill.country = input.country;
      if (!match.city && input.city) fill.city = input.city;
      if (!match.address && input.address) fill.address = input.address;
      if (!match.idType && input.idType) fill.idType = input.idType;
      if (!match.idNumber && input.idNumber) fill.idNumber = input.idNumber;
      if (!match.dateOfBirth && input.dateOfBirth) fill.dateOfBirth = dateOnly(input.dateOfBirth);
      if (!match.isVip && input.isVip) fill.isVip = true;
      if (input.notes && !(match.notes ?? "").includes(input.notes)) fill.notes = match.notes ? `${match.notes}\n${input.notes}` : input.notes;
      if (!Object.keys(fill).length) { result.unchanged += 1; continue; }
      const updated = await tx.guest.update({ where: { id: match.id }, data: fill, select: { id: true, fullName: true, email: true, phone: true, country: true, city: true, address: true, idType: true, idNumber: true, dateOfBirth: true, notes: true, isVip: true } });
      index(updated);
      result.updated += 1;
    }
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "guest.imported", entityType: "guest", metadata: { rows: rows.length, created: result.created, updated: result.updated, unchanged: result.unchanged, errors: result.errors.length } });
  }, { timeout: 120_000, maxWait: 10_000 });
  return result;
}

/** All guests as CSV rows, in the same column layout the importer understands. */
export async function exportGuestsForUser() {
  const context = await requireScopedAccess("guests.read");
  const rows = await getPrisma().guest.findMany({ where: guestVisibility(context), orderBy: { fullName: "asc" }, take: 50_000, select: { fullName: true, email: true, phone: true, city: true, country: true, address: true, idType: true, idNumber: true, dateOfBirth: true, isVip: true, notes: true, createdAt: true } });
  return [
    ["Full name", "Email", "Phone", "City", "Country", "Address", "ID type", "ID number", "Date of birth", "VIP", "Notes", "Added on"],
    ...rows.map((row) => [row.fullName, row.email ?? "", row.phone ?? "", row.city ?? "", row.country ?? "", row.address ?? "", row.idType ?? "", row.idNumber ?? "", row.dateOfBirth ? toIsoDate(row.dateOfBirth) : "", row.isVip ? "yes" : "", row.notes ?? "", toIsoDate(row.createdAt)]),
  ];
}
