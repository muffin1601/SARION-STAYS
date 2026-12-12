/**
 * Sections switched on for this workspace. Sarion Stays is one apartment run by
 * a single host: bookings, the calendar (with portal sync), guests, payments and
 * housekeeping. The wider PMS sections are hidden. Their code and tables remain:
 * set a flag to true to bring a section back.
 */
export const enabledSections = {
  reservations: true,
  enquiries: false,
  payments: true,
  reminders: false,
  housekeeping: true,
  reports: false,
  staff: false,
} as const;

export type OptionalSection = keyof typeof enabledSections;

const hrefSection: Record<string, OptionalSection> = {
  "/reservations": "reservations",
  "/enquiries": "enquiries",
  "/payments": "payments",
  "/reminders": "reminders",
  "/housekeeping": "housekeeping",
  "/reports": "reports",
  "/staff": "staff",
};

export const isSectionEnabled = (section: OptionalSection) => enabledSections[section];
export const isHrefEnabled = (href: string) => {
  const section = hrefSection[href];
  return section ? enabledSections[section] : true;
};

/** True when a request path belongs to a switched-off section (its pages or its API routes). */
export function isPathDisabled(pathname: string) {
  return Object.entries(hrefSection).some(([href, section]) => !enabledSections[section] && (pathname === href || pathname.startsWith(`${href}/`) || pathname === `/api${href}` || pathname.startsWith(`/api${href}/`)));
}
