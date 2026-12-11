import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date.");
export const availabilityBlockSchema = z.object({
  propertyId: z.string().uuid(), unitId: z.string().uuid().optional().or(z.literal("")), category: z.enum(["maintenance","owner_stay","personal_use","closure"]),
  reason: z.string().trim().min(2).max(240), notes: z.string().trim().max(2000).optional().or(z.literal("")), startsOn: date, endsOn: date,
}).refine((value)=>value.endsOn>value.startsOn,{path:["endsOn"],message:"End date must be after the start date."});

export const icalFeedSchema = z.object({ propertyId:z.string().uuid(),unitId:z.string().uuid().optional().or(z.literal("")),channelListingId:z.string().uuid().optional().or(z.literal("")),providerName:z.string().trim().min(2).max(120),feedUrl:z.string().url().max(2000) });
export type AvailabilityBlockInput=z.output<typeof availabilityBlockSchema>;
export type IcalFeedInput=z.output<typeof icalFeedSchema>;
