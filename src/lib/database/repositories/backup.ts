import "server-only";

import ExcelJS from "exceljs";
import { getPrisma } from "@/lib/prisma/client";
import { nightsBetween, toIsoDate } from "@/lib/operations/dates";
import { balanceMinor, netCollectedMinor, toMinor } from "@/lib/operations/money";
import { reservationSources } from "@/lib/operations/reservations";
import { paymentStatus, paymentStatusLabels } from "@/lib/operations/stays";
import { paymentMethods } from "@/lib/validations/operations";
import { writeAudit } from "./audit";
import { propertyFilter, requireOwnerExport } from "./scope";

const time = (value: Date | null) => (value ? value.toISOString().slice(11, 16) : "");
const rupees = (minor: number) => minor / 100;
const label = (value: string) => value.toLowerCase().replace(/_/g, " ").replace(/^\w/, (first) => first.toUpperCase());

type Column = { header: string; key: string; width?: number; kind?: "date" | "money" };

function addSheet(book: ExcelJS.Workbook, name: string, columns: Column[], rows: Array<Record<string, unknown>>) {
  const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map((column) => ({ header: column.header, key: column.key, width: column.width ?? 16, style: column.kind === "date" ? { numFmt: "dd-mmm-yyyy" } : column.kind === "money" ? { numFmt: "#,##0.00" } : {} }));
  // Values are written as plain cells; exceljs only creates formulas from explicit { formula } objects.
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return sheet;
}

/**
 * Everything the business has recorded, as one Excel workbook. Owner only: it carries every
 * guest's contact details. Each download is written to the audit log.
 */
export async function exportWorkbookForUser() {
  const context = await requireOwnerExport("reservations.read");
  const prisma = getPrisma();
  const scope = { organisationId: context.organisationId, ...propertyFilter(context) };
  const [reservations, guests, payments, blocks, portal, tasks] = await Promise.all([
    prisma.reservation.findMany({ where: scope, orderBy: { checkIn: "asc" }, include: { guest: { select: { fullName: true, phone: true, email: true } }, property: { select: { name: true } }, unit: { select: { name: true } }, payments: { select: { kind: true, status: true, amount: true } } } }),
    prisma.guest.findMany({ where: { organisationId: context.organisationId }, orderBy: { fullName: "asc" }, include: { _count: { select: { reservations: true } } } }),
    prisma.payment.findMany({ where: scope, orderBy: [{ paidOn: "asc" }, { createdAt: "asc" }], include: { reservation: { select: { reference: true, guest: { select: { fullName: true } } } } } }),
    prisma.availabilityBlock.findMany({ where: scope, orderBy: { startsOn: "asc" } }),
    prisma.calendarEvent.findMany({ where: { ...scope, source: "EXTERNAL" }, orderBy: { startsOn: "asc" }, include: { icalFeed: { select: { providerName: true } } } }),
    prisma.housekeepingTask.findMany({ where: scope, orderBy: [{ scheduledOn: "asc" }, { createdAt: "asc" }], include: { reservation: { select: { reference: true, guest: { select: { fullName: true } } } }, completedBy: { select: { fullName: true, email: true } } } }),
  ]);

  const book = new ExcelJS.Workbook();
  book.creator = "Sarion Stays";
  book.created = new Date();

  addSheet(book, "Bookings", [
    { header: "Reference", key: "reference", width: 12 }, { header: "Status", key: "status", width: 12 }, { header: "Type", key: "type", width: 11 },
    { header: "Check-in", key: "checkIn", kind: "date", width: 13 }, { header: "Arrival time", key: "arrival", width: 11 },
    { header: "Check-out", key: "checkOut", kind: "date", width: 13 }, { header: "Departure time", key: "departure", width: 13 }, { header: "Nights", key: "nights", width: 8 },
    { header: "Guest", key: "guest", width: 24 }, { header: "Phone", key: "phone", width: 14 }, { header: "Email", key: "email", width: 22 },
    { header: "Adults", key: "adults", width: 8 }, { header: "Children", key: "children", width: 9 }, { header: "Source", key: "source", width: 13 }, { header: "Portal code", key: "externalReference", width: 14 },
    { header: "Total", key: "total", kind: "money", width: 11 }, { header: "Paid", key: "paid", kind: "money", width: 11 }, { header: "Balance", key: "balance", kind: "money", width: 11 }, { header: "Payment status", key: "paymentStatus", width: 14 }, { header: "Currency", key: "currency", width: 9 },
    { header: "Property", key: "property", width: 16 }, { header: "Unit", key: "unit", width: 18 },
    { header: "Guest requests", key: "requests", width: 30 }, { header: "Private notes", key: "notes", width: 50 }, { header: "Cancellation reason", key: "cancellation", width: 24 }, { header: "Created", key: "created", kind: "date", width: 13 },
  ], reservations.map((row) => ({
    reference: row.reference, status: label(row.status), type: row.stayType === "day_use" ? "Day-use" : "Overnight",
    checkIn: row.checkIn, arrival: time(row.arrivalTime), checkOut: row.checkOut, departure: time(row.departureTime), nights: nightsBetween(toIsoDate(row.checkIn), toIsoDate(row.checkOut)),
    guest: row.guest.fullName, phone: row.guest.phone ?? "", email: row.guest.email ?? "", adults: row.adults, children: row.children,
    source: reservationSources[row.source] ?? row.source, externalReference: row.externalReference ?? "",
    total: rupees(toMinor(row.totalAmount)), paid: rupees(netCollectedMinor(row.payments)), balance: rupees(balanceMinor(row.totalAmount, row.payments)), paymentStatus: row.status === "CANCELLED" || row.status === "NO_SHOW" ? "" : paymentStatusLabels[paymentStatus(toMinor(row.totalAmount), netCollectedMinor(row.payments))], currency: row.currency,
    property: row.property.name, unit: row.unit.name, requests: row.specialRequests ?? "", notes: row.internalNotes ?? "", cancellation: row.cancellationReason ?? "", created: row.createdAt,
  })));

  addSheet(book, "Guests", [
    { header: "Name", key: "name", width: 24 }, { header: "Phone", key: "phone", width: 14 }, { header: "Email", key: "email", width: 22 },
    { header: "Address", key: "address", width: 40 }, { header: "City", key: "city", width: 14 }, { header: "Country", key: "country", width: 11 },
    { header: "ID type", key: "idType", width: 14 }, { header: "ID (last 4 only)", key: "idNumber", width: 16 }, { header: "Date of birth", key: "dob", kind: "date", width: 13 },
    { header: "VIP", key: "vip", width: 6 }, { header: "Bookings", key: "stays", width: 9 }, { header: "Notes", key: "notes", width: 50 }, { header: "Added on", key: "added", kind: "date", width: 13 },
  ], guests.map((row) => ({
    name: row.fullName, phone: row.phone ?? "", email: row.email ?? "", address: row.address ?? "", city: row.city ?? "", country: row.country ?? "",
    idType: row.idType ?? "", idNumber: row.idNumber ?? "", dob: row.dateOfBirth ?? "", vip: row.isVip ? "Yes" : "", stays: row._count.reservations, notes: row.notes ?? "", added: row.createdAt,
  })));

  addSheet(book, "Payments", [
    { header: "Date", key: "paidOn", kind: "date", width: 13 }, { header: "Booking", key: "reference", width: 12 }, { header: "Guest", key: "guest", width: 24 },
    { header: "Type", key: "kind", width: 10 }, { header: "Status", key: "status", width: 10 }, { header: "Method", key: "method", width: 18 },
    { header: "Amount", key: "amount", kind: "money", width: 12 }, { header: "Currency", key: "currency", width: 9 }, { header: "Reference", key: "ref", width: 16 },
    { header: "Notes", key: "notes", width: 40 }, { header: "Void reason", key: "voidReason", width: 24 },
  ], payments.map((row) => ({
    paidOn: row.paidOn, reference: row.reservation.reference, guest: row.reservation.guest.fullName, kind: label(row.kind), status: label(row.status),
    method: paymentMethods[row.method] ?? row.method, amount: (row.kind === "REFUND" ? -1 : 1) * rupees(toMinor(row.amount)), currency: row.currency,
    ref: row.reference ?? "", notes: row.notes ?? "", voidReason: row.voidReason ?? "",
  })));

  addSheet(book, "Blocked Dates", [
    { header: "From", key: "from", kind: "date", width: 13 }, { header: "Open again on", key: "to", kind: "date", width: 14 }, { header: "Nights", key: "nights", width: 8 },
    { header: "Category", key: "category", width: 16 }, { header: "Reason", key: "reason", width: 30 }, { header: "Status", key: "status", width: 11 }, { header: "Notes", key: "notes", width: 30 },
  ], blocks.map((row) => ({ from: row.startsOn, to: row.endsOn, nights: nightsBetween(toIsoDate(row.startsOn), toIsoDate(row.endsOn)), category: label(row.category), reason: row.reason, status: label(row.status), notes: row.notes ?? "" })));

  addSheet(book, "Housekeeping", [
    { header: "Date", key: "date", kind: "date", width: 13 }, { header: "Task", key: "title", width: 30 }, { header: "Status", key: "status", width: 12 },
    { header: "Booking", key: "booking", width: 12 }, { header: "Guest", key: "guest", width: 24 }, { header: "Notes", key: "notes", width: 30 },
    { header: "Completed", key: "completedAt", kind: "date", width: 13 }, { header: "Completed by", key: "completedBy", width: 18 }, { header: "Completion note", key: "completionNotes", width: 30 },
  ], tasks.map((row) => ({ date: row.scheduledOn, title: row.title, status: label(row.status), booking: row.reservation?.reference ?? "", guest: row.reservation?.guest.fullName ?? "", notes: row.notes ?? "", completedAt: row.completedAt ?? "", completedBy: row.completedBy?.fullName || row.completedBy?.email || "", completionNotes: row.completionNotes ?? "" })));

  addSheet(book, "Portal closures", [
    { header: "Portal", key: "portal", width: 16 }, { header: "From", key: "from", kind: "date", width: 13 }, { header: "Open again on", key: "to", kind: "date", width: 14 },
    { header: "Nights", key: "nights", width: 8 }, { header: "Status", key: "status", width: 11 }, { header: "Summary", key: "summary", width: 30 },
  ], portal.map((row) => ({ portal: row.icalFeed?.providerName ?? "Portal", from: row.startsOn, to: row.endsOn, nights: nightsBetween(toIsoDate(row.startsOn), toIsoDate(row.endsOn)), status: label(row.status), summary: row.summary ?? "" })));

  const buffer = await book.xlsx.writeBuffer();
  await prisma.$transaction((tx) => writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "data.exported", entityType: "organisation", entityId: context.organisationId, metadata: { format: "xlsx", bookings: reservations.length, guests: guests.length, payments: payments.length, tasks: tasks.length } }));
  return buffer;
}
