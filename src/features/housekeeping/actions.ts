"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction, type ActionResult } from "@/features/shared/action-result";
import { assignHousekeepingTaskForUser, createHousekeepingTaskForUser, updateHousekeepingStatusForUser } from "@/lib/database/repositories/housekeeping";
import { housekeepingStatusSchema, housekeepingTaskSchema } from "@/lib/validations/operations";

export async function createHousekeepingTask(input: unknown): Promise<ActionResult> {
  const result = await runAction(housekeepingTaskSchema, input, createHousekeepingTaskForUser, "Task created.");
  if (result.ok) { revalidatePath("/housekeeping"); revalidatePath("/dashboard"); }
  return result;
}

export async function updateHousekeepingStatus(input: unknown): Promise<ActionResult> {
  const result = await runAction(housekeepingStatusSchema, input, updateHousekeepingStatusForUser, "Task updated.");
  if (result.ok) { revalidatePath("/housekeeping"); revalidatePath("/dashboard"); }
  return result;
}

const assignSchema = z.object({ id: z.string().uuid(), assignedToId: z.string().uuid().optional().or(z.literal("")).transform((value) => value || undefined) });
export async function assignHousekeepingTask(input: unknown): Promise<ActionResult> {
  const result = await runAction(assignSchema, input, assignHousekeepingTaskForUser, "Task assigned.");
  if (result.ok) revalidatePath("/housekeeping");
  return result;
}
