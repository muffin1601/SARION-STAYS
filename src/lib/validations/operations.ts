import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");
const optionalDate = date.optional().or(z.literal("")).transform((value) => value || undefined);
const optionalUuid = z.string().uuid().optional().or(z.literal("")).transform((value) => value || undefined);
const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal("")).transform((value) => value || undefined);
const optionalTime = z.string().regex(/^\d{2}:\d{2}$/, "Use a valid time.").optional().or(z.literal("")).transform((value) => value || undefined);
const money =z.coerce.number({ message: "Enter an amount." }).min(0, "Amount cannot be negative.").max(99_999_999, "Amount is too large.").multipleOf(0.01, "Use at most two decimal places.");
const checkbox = z.union([z.literal("on"), z.literal("true"), z.literal(true), z.literal("false"), z.literal(false), z.literal("")]).optional().transform((value) => value === "on" || value === "true" || value === true);
const phone = optionalText(40).refine((value) => !value || /^[+()\d\s.-]{6,40}$/.test(value), "Use a valid phone number.");
const email = z.string().trim().max(254).email("Use a valid email address.").optional().or(z.literal("")).transform((value) => value || undefined);

export const guestSchema = z.object({
  fullName: z.string({ message: "Guest name is missing." }).trim().min(2, "Enter the guest's name.").max(160),
  email,
  phone,
  country: optionalText(80),
  city: optionalText(80),
  address: optionalText(500),
  idType: optionalText(40),
  idNumber: optionalText(80),
  dateOfBirth: optionalDate,
  notes: optionalText(4000),
  isVip: checkbox,
  marketingOptIn: checkbox,
});
export type GuestInput = z.output<typeof guestSchema>;

export const reservationSchema = z.object({
  propertyId: z.string().uuid("Select a property."),
  unitId: z.string().uuid("Select a unit."),
  guestId: optionalUuid,
  guestName: optionalText(160),
  guestEmail: email,
  guestPhone: phone,
  enquiryId: optionalUuid,
  stayType: z.enum(["overnight", "day_use"]).default("overnight"),
  checkIn: date,
  // A day-use stay ends on its check-in date, so the form need not send a check-out.
  checkOut: date.optional().or(z.literal("")),
  arrivalTime: optionalTime,
  departureTime: optionalTime,
  adults: z.coerce.number().int().min(1, "At least one adult is required.").max(50),
  children: z.coerce.number().int().min(0).max(50).default(0),
  status: z.enum(["confirmed", "tentative"]).default("confirmed"),
  source: z.string().trim().min(2).max(40).default("direct"),
  externalReference: optionalText(120),
  totalAmount: money,
  paymentDueOn: optionalDate,
  specialRequests: optionalText(4000),
  internalNotes: optionalText(4000),
  allowImportedOverlap: checkbox,
  // Money received when the booking is made (new bookings only); recorded as its first payment.
  paidNow: z.union([money, z.literal("")]).optional().transform((value) => (value === "" || value === undefined ? 0 : value)),
  paidMethod: z.enum(["cash", "upi", "card", "bank_transfer", "ota_collected", "cheque", "other"]).default("upi"),
}).transform((value) => ({ ...value, checkOut: value.stayType === "day_use" ? value.checkIn : value.checkOut || "" }))
  .refine((value) => value.stayType === "day_use" || value.checkOut > value.checkIn, { path: ["checkOut"], message: "Check-out must be after check-in." })
  .refine((value) => value.paidNow <= value.totalAmount, { path: ["paidNow"], message: "The amount received cannot be more than the booking total." })
  .refine((value) => value.stayType !== "day_use" || !value.arrivalTime || !value.departureTime || value.departureTime > value.arrivalTime, { path: ["departureTime"], message: "Departure must be after arrival." })
  .refine((value) => value.guestId || (value.guestName && value.guestName.length >= 2), { path: ["guestName"], message: "Choose an existing guest or enter a new guest's name." });
export type ReservationInput = z.output<typeof reservationSchema>;

export const reservationActionSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(["confirm", "check_in", "check_out", "cancel", "no_show"]),
  reason: optionalText(240),
});

export const paymentSchema = z.object({
  reservationId: z.string().uuid(),
  kind: z.enum(["payment", "refund"]).default("payment"),
  method: z.enum(["cash", "upi", "card", "bank_transfer", "ota_collected", "cheque", "other"]),
  amount: money.refine((value) => value > 0, "Amount must be greater than zero."),
  paidOn: date,
  reference: optionalText(120),
  notes: optionalText(2000),
});
export type PaymentInput = z.output<typeof paymentSchema>;

export const voidPaymentSchema = z.object({ id: z.string().uuid(), reason: z.string().trim().min(3, "Give a reason for voiding.").max(240) });

export const enquirySchema = z.object({
  name: z.string().trim().min(2, "Enter the enquirer's name.").max(160),
  email,
  phone,
  propertyId: optionalUuid,
  unitId: optionalUuid,
  source: z.string().trim().min(2).max(40).default("phone"),
  status: z.enum(["new", "contacted", "quoted", "lost"]).default("new"),
  checkIn: optionalDate,
  checkOut: optionalDate,
  adults: z.coerce.number().int().min(1).max(50).default(1),
  children: z.coerce.number().int().min(0).max(50).default(0),
  budget: z.union([money, z.literal("")]).optional().transform((value) => (value === "" || value === undefined ? undefined : value)),
  message: optionalText(4000),
  notes: optionalText(4000),
  assignedToId: optionalUuid,
  followUpOn: optionalDate,
  lostReason: optionalText(240),
}).refine((value) => value.email || value.phone, { path: ["phone"], message: "Enter an email address or phone number." })
  .refine((value) => !value.checkIn || !value.checkOut || value.checkOut > value.checkIn, { path: ["checkOut"], message: "Check-out must be after check-in." });
export type EnquiryInput = z.output<typeof enquirySchema>;

export const reminderSchema = z.object({
  title: z.string().trim().min(2, "Enter a title.").max(200),
  notes: optionalText(2000),
  category: z.enum(["general", "arrival", "payment", "follow_up", "maintenance", "departure"]).default("general"),
  dueOn: date,
  dueTime: z.string().regex(/^\d{2}:\d{2}$/, "Use a valid time.").default("09:00"),
  propertyId: optionalUuid,
  reservationId: optionalUuid,
  assignedToId: optionalUuid,
});
export type ReminderInput = z.output<typeof reminderSchema>;

export const housekeepingTaskSchema = z.object({
  propertyId: z.string().uuid("Select a property."),
  unitId: optionalUuid,
  taskType: z.enum(["turnover", "deep_clean", "inspection", "linen_change", "maintenance", "other"]).default("turnover"),
  title: z.string().trim().min(2, "Enter a title.").max(200),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  scheduledOn: date,
  assignedToId: optionalUuid,
  notes: optionalText(2000),
});
export type HousekeepingTaskInput = z.output<typeof housekeepingTaskSchema>;

export const housekeepingStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "in_progress", "completed", "cancelled"]),
  completionNotes: optionalText(2000),
});

export const reportFilterSchema = z.object({ from: date, to: date, propertyId: optionalUuid })
  .refine((value) => value.to > value.from, { path: ["to"], message: "End date must be after the start date." })
  .refine((value) => (new Date(value.to).getTime() - new Date(value.from).getTime()) / 86_400_000 <= 731, { path: ["to"], message: "Reports cover at most two years." });

export const paymentMethods: Record<string, string> = {
  cash: "Cash", upi: "UPI", card: "Card", bank_transfer: "Bank transfer", ota_collected: "Collected by OTA", cheque: "Cheque", other: "Other",
};
export const enquirySources: Record<string, string> = {
  phone: "Phone", whatsapp: "WhatsApp", email: "Email", website: "Website", walk_in: "Walk-in", referral: "Referral", social: "Social media", other: "Other",
};
export const housekeepingTaskTypes: Record<string, string> = {
  turnover: "Turnover clean", deep_clean: "Deep clean", inspection: "Inspection", linen_change: "Linen change", maintenance: "Maintenance", other: "Other",
};
export const reminderCategories: Record<string, string> = {
  general: "General", arrival: "Arrival", payment: "Payment", follow_up: "Follow-up", maintenance: "Maintenance", departure: "Departure",
};
