import { z } from "zod";

const optionalText = z.string().trim().max(500).optional().or(z.literal(""));
export const propertySchema = z.object({
  name: z.string().trim().min(2, "Enter a property name").max(120),
  code: z.string().trim().min(2).max(24).regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers and hyphens only"),
  propertyType: z.enum(["apartment", "villa", "guesthouse", "hotel", "homestay", "other"]),
  status: z.enum(["draft", "active", "inactive"]),
  shortDescription: z.string().trim().max(240).optional().or(z.literal("")),
  description: z.string().trim().max(5000).optional().or(z.literal("")),
  country: z.string().trim().min(2),
  state: z.string().trim().min(2),
  city: z.string().trim().min(2),
  locality: optionalText,
  address: z.string().trim().min(5).max(500),
  postalCode: z.string().trim().min(3).max(16),
  latitude: z.coerce.number().min(-90).max(90).optional().or(z.literal("")),
  longitude: z.coerce.number().min(-180).max(180).optional().or(z.literal("")),
  checkInTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  checkOutTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timezone: z.string().min(3),
  currency: z.string().length(3),
  phone: optionalText,
  email: z.string().email().optional().or(z.literal("")),
  autoCreateUnit: z.boolean().default(false),
});

export type PropertyInput = z.output<typeof propertySchema>;
export type PropertyFormInput = z.input<typeof propertySchema>;

export const unitSchema = z.object({
  propertyId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(1).max(24),
  unitType: z.enum(["entire_place", "room", "suite", "villa", "bed", "other"]),
  maxOccupancy: z.coerce.number().int().min(1).max(100),
  adultsCapacity: z.coerce.number().int().min(1).max(100),
  childrenCapacity: z.coerce.number().int().min(0).max(100),
  beds: z.coerce.number().int().min(0).max(50),
  bathrooms: z.coerce.number().min(0).max(50),
  bedConfiguration: optionalText,
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
}).superRefine((value, context) => {
  if (value.adultsCapacity > value.maxOccupancy) {
    context.addIssue({ code: "custom", path: ["adultsCapacity"], message: "Adults cannot exceed maximum occupancy" });
  }
  if (value.childrenCapacity > value.maxOccupancy) {
    context.addIssue({ code: "custom", path: ["childrenCapacity"], message: "Children cannot exceed maximum occupancy" });
  }
});

export const channelListingSchema = z.object({
  propertyId: z.string().uuid(),
  unitId: z.string().uuid().optional().or(z.literal("")),
  platformId: z.string().uuid(),
  externalListingId: z.string().trim().min(1).max(200),
  externalListingName: z.string().trim().min(2).max(200),
  listingUrl: z.string().url().optional().or(z.literal("")),
  icalImportUrl: z.string().url().optional().or(z.literal("")),
  mappingNotes: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const idListSchema = z.array(z.string().uuid()).max(500).transform((ids) => [...new Set(ids)]);
