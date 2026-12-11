"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction, type ActionResult } from "@/features/shared/action-result";
import { createGuestForUser, importGuestsForUser, updateGuestForUser, type GuestImportResult } from "@/lib/database/repositories/guests";
import { guestSchema } from "@/lib/validations/operations";

export async function createGuest(input: unknown): Promise<ActionResult> {
  const result = await runAction(guestSchema, input, createGuestForUser, "Guest created.");
  if (result.ok) revalidatePath("/guests");
  return result;
}

export async function updateGuest(id: string, input: unknown): Promise<ActionResult> {
  const result = await runAction(guestSchema, input, (value) => updateGuestForUser(id, value), "Guest profile saved.");
  if (result.ok) { revalidatePath("/guests"); revalidatePath(`/guests/${id}`); }
  return result;
}

const importBatchSchema = z.array(z.object({ row: z.number().int().positive(), data: z.record(z.string(), z.string()) })).min(1).max(250);

export async function importGuests(rows: unknown): Promise<{ ok: boolean; error?: string; result?: GuestImportResult }> {
  const parsed = importBatchSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, error: "The file could not be read. Check it has a header row and at most 250 rows per batch." };
  try {
    const result = await importGuestsForUser(parsed.data);
    revalidatePath("/guests");
    revalidatePath("/dashboard");
    return { ok: true, result };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return { ok: false, error: /permission|Authentication|denied/i.test(message) ? "You do not have permission to import guests." : "The import could not be completed. No rows from this batch were saved." };
  }
}
