import type { LucideIcon } from "lucide-react";
import {
  BellRing, BrushCleaning, CalendarDays, ChartNoAxesColumn, CircleDollarSign, ClipboardCheck,
  Gauge, Hotel, Inbox, Settings, ShieldCheck, UsersRound,
} from "lucide-react";
import type { Permission } from "@/lib/auth/access-policy";
import { isHrefEnabled } from "./features";

export type NavGroup = "Overview" | "Operations" | "Portfolio" | "Workspace";
export type NavItem = { label: string; href: string; icon: LucideIcon; permission?: Permission; group: NavGroup };
export const navGroups: NavGroup[] = ["Overview", "Operations", "Portfolio", "Workspace"];

export const navigation: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: Gauge, permission: "properties.read", group: "Overview" },
  { label: "Reservations", href: "/reservations", icon: ClipboardCheck, permission: "reservations.read", group: "Operations" },
  { label: "Calendar", href: "/calendar", icon: CalendarDays, permission: "calendar.read", group: "Operations" },
  { label: "Enquiries", href: "/enquiries", icon: Inbox, permission: "enquiries.read", group: "Operations" },
  { label: "Guests", href: "/guests", icon: UsersRound, permission: "guests.read", group: "Operations" },
  { label: "Payments", href: "/payments", icon: CircleDollarSign, permission: "payments.read", group: "Operations" },
  { label: "Housekeeping", href: "/housekeeping", icon: BrushCleaning, permission: "housekeeping.read", group: "Operations" },
  { label: "Reminders", href: "/reminders", icon: BellRing, permission: "reminders.read", group: "Operations" },
  { label: "Reports", href: "/reports", icon: ChartNoAxesColumn, permission: "reports.read", group: "Overview" },
  { label: "Properties", href: "/properties", icon: Hotel, permission: "properties.read", group: "Portfolio" },
  { label: "Staff & Roles", href: "/staff", icon: ShieldCheck, permission: "staff.manage", group: "Workspace" },
  { label: "Settings", href: "/settings", icon: Settings, group: "Workspace" },
];

const mobilePriority = ["/dashboard", "/calendar", "/properties", "/guests", "/reservations", "/housekeeping"];

/** Hrefs visible to a role; null (unknown role, e.g. setup mode) shows everything. */
export function visibleHrefs(can: ((permission: Permission) => boolean) | null) {
  return navigation.filter((item) => isHrefEnabled(item.href) && (!can || !item.permission || can(item.permission))).map((item) => item.href);
}

export function mobileHrefs(visible: string[]) {
  return mobilePriority.filter((href) => visible.includes(href)).slice(0, 4);
}
