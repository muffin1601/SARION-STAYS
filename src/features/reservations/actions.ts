"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction, type ActionResult } from "@/features/shared/action-result";
import { checkReservationAvailabilityForUser, createReservationForUser, transitionReservationForUser, updateReservationForUser } from "@/lib/database/repositories/reservations";
import { searchGuestsForUser } from "@/lib/database/repositories/guests";
import { recordPaymentForUser, voidPaymentForUser } from "@/lib/database/repositories/payments";
import { paymentSchema, reservationActionSchema, reservationSchema, voidPaymentSchema } from "@/lib/validations/operations";

const refresh = (id?: string) => {
  for (const path of ["/reservations", "/calendar", "/dashboard", "/payments", "/reminders", "/housekeeping", "/enquiries"]) revalidatePath(path);
  if (id) revalidatePath(`/reservations/${id}`);
};

export async function createReservation(input: unknown): Promise<ActionResult> {
  const result = await runAction(reservationSchema, input, createReservationForUser, "Reservation created.");
  if (result.ok) refresh(result.id);
  return result;
}

export async function updateReservation(id: string, input: unknown): Promise<ActionResult> {
  const result = await runAction(reservationSchema, input, (value) => updateReservationForUser(id, value), "Reservation updated.");
  if (result.ok) refresh(id);
  return result;
}

export async function changeReservationStatus(input: unknown): Promise<ActionResult> {
  const result = await runAction(reservationActionSchema, input, async (value) => { await transitionReservationForUser(value); return { id: value.id }; }, "Reservation status updated.");
  if (result.ok) refresh(result.id);
  return result;
}

const time = z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")).transform((value) => value || undefined);
const availabilitySchema = z.object({ propertyId: z.string().uuid(), unitId: z.string().uuid(), stayType: z.enum(["overnight", "day_use"]).default("overnight"), checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), arrivalTime: time, departureTime: time, excludeReservationId: z.string().uuid().optional() })
  .refine((value) => (value.stayType === "day_use" ? value.checkOut === value.checkIn : value.checkOut > value.checkIn));

export async function checkAvailability(input: unknown) {
  const parsed = availabilitySchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Choose a unit and valid dates first." };
  try {
    return { ok: true as const, conflicts: await checkReservationAvailabilityForUser(parsed.data) };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Availability could not be checked." };
  }
}

export async function findGuests(query: string) {
  try {
    return await searchGuestsForUser(String(query).slice(0, 80));
  } catch {
    return [];
  }
}

export async function recordPayment(input: unknown): Promise<ActionResult> {
  const parsed = paymentSchema.safeParse(input);
  const result = await runAction(paymentSchema, input, recordPaymentForUser, "Payment recorded.");
  if (result.ok && parsed.success) refresh(parsed.data.reservationId);
  return result;
}

export async function voidPayment(input: unknown, reservationId: string): Promise<ActionResult> {
  const result = await runAction(voidPaymentSchema, input, voidPaymentForUser, "Payment voided.");
  if (result.ok) refresh(reservationId);
  return result;
}
