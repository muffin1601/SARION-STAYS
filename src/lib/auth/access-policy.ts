import type { MembershipRole } from "@/generated/prisma/enums";

export type Permission =
  | "properties.read"
  | "properties.write"
  | "units.write"
  | "channels.write"
  | "calendar.read"
  | "calendar.write"
  | "calendar.sync"
  | "staff.manage"
  | "settings.write"
  | "guests.read"
  | "guests.write"
  | "reservations.read"
  | "reservations.write"
  | "enquiries.read"
  | "enquiries.write"
  | "payments.read"
  | "payments.write"
  | "payments.void"
  | "reminders.read"
  | "reminders.write"
  | "housekeeping.read"
  | "housekeeping.write"
  | "housekeeping.update"
  | "reports.read";

const propertyManager: Permission[] = [
  "properties.read", "properties.write", "units.write", "channels.write",
  "calendar.read", "calendar.write", "calendar.sync",
  "guests.read", "guests.write", "reservations.read", "reservations.write",
  "enquiries.read", "enquiries.write", "payments.read", "payments.write", "payments.void",
  "reminders.read", "reminders.write", "housekeeping.read", "housekeeping.write", "housekeeping.update",
  "reports.read",
];

const frontDesk: Permission[] = [
  "properties.read", "calendar.read",
  "guests.read", "guests.write", "reservations.read", "reservations.write",
  "enquiries.read", "enquiries.write", "payments.read", "payments.write",
  "reminders.read", "reminders.write", "housekeeping.read",
];

const housekeeping: Permission[] = ["properties.read", "calendar.read", "housekeeping.read", "housekeeping.update", "reminders.read"];

export function roleHasPermission(role: MembershipRole, permission: Permission) {
  if (role === "OWNER" || role === "ADMINISTRATOR") return true;
  if (role === "PROPERTY_MANAGER") return propertyManager.includes(permission);
  if (role === "FRONT_DESK") return frontDesk.includes(permission);
  if (role === "HOUSEKEEPING") return housekeeping.includes(permission);
  return false;
}
