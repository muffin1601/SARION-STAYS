import "server-only";

import { isSectionEnabled } from "@/config/features";
import { roleHasPermission } from "@/lib/auth/access-policy";
import { getPrisma } from "@/lib/prisma/client";
import { toIsoDate } from "@/lib/operations/dates";
import { guestVisibility } from "./guests";
import { propertyFilter, requireScopedAccess } from "./scope";

export async function globalSearchForUser(query: string) {
  const context = await requireScopedAccess("properties.read");
  const term = query.trim().slice(0, 80);
  if (term.length < 2) return { properties: [], reservations: [], guests: [], enquiries: [] };
  const prisma = getPrisma();
  const insensitive = "insensitive" as const;
  const can = (permission: Parameters<typeof roleHasPermission>[1]) => roleHasPermission(context.role, permission);
  const [properties, reservations, guests, enquiries] = await Promise.all([
    prisma.property.findMany({ where: { organisationId: context.organisationId, status: { not: "ARCHIVED" }, ...(context.propertyIds ? { id: { in: context.propertyIds } } : {}), OR: [{ name: { contains: term, mode: insensitive } }, { code: { contains: term, mode: insensitive } }, { city: { contains: term, mode: insensitive } }] }, take: 6, select: { id: true, name: true, code: true, city: true } }),
    can("reservations.read") && isSectionEnabled("reservations") ? prisma.reservation.findMany({ where: { organisationId: context.organisationId, ...propertyFilter(context), OR: [{ reference: { contains: term, mode: insensitive } }, { externalReference: { contains: term, mode: insensitive } }, { guest: { fullName: { contains: term, mode: insensitive } } }, { guest: { phone: { contains: term } } }] }, orderBy: { checkIn: "desc" }, take: 8, select: { id: true, reference: true, status: true, checkIn: true, checkOut: true, guest: { select: { fullName: true } }, property: { select: { name: true } } } }) : Promise.resolve([]),
    can("guests.read") ? prisma.guest.findMany({ where: { AND: [guestVisibility(context), { OR: [{ fullName: { contains: term, mode: insensitive } }, { email: { contains: term, mode: insensitive } }, { phone: { contains: term } }] }] }, take: 6, select: { id: true, fullName: true, email: true, phone: true } }) : Promise.resolve([]),
    can("enquiries.read") && isSectionEnabled("enquiries") ? prisma.enquiry.findMany({ where: { organisationId: context.organisationId, ...(context.propertyIds ? { OR: [{ propertyId: null }, { propertyId: { in: context.propertyIds } }] } : {}), AND: [{ OR: [{ name: { contains: term, mode: insensitive } }, { email: { contains: term, mode: insensitive } }, { phone: { contains: term } }] }] }, orderBy: { createdAt: "desc" }, take: 6, select: { id: true, name: true, status: true } }) : Promise.resolve([]),
  ]);
  return {
    properties,
    reservations: reservations.map((row) => ({ id: row.id, reference: row.reference, status: row.status.toLowerCase(), checkIn: toIsoDate(row.checkIn), checkOut: toIsoDate(row.checkOut), guest: row.guest.fullName, property: row.property.name })),
    guests,
    enquiries: enquiries.map((row) => ({ ...row, status: row.status.toLowerCase() })),
  };
}
