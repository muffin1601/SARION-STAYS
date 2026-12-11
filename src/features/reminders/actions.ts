"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { runAction, type ActionResult } from "@/features/shared/action-result";
import { createReminderForUser, setReminderStatusForUser } from "@/lib/database/repositories/reminders";
import { reminderSchema } from "@/lib/validations/operations";

export async function createReminder(input: unknown): Promise<ActionResult> {
  const result = await runAction(reminderSchema, input, createReminderForUser, "Reminder added.");
  if (result.ok) { revalidatePath("/reminders"); revalidatePath("/", "layout"); }
  return result;
}

const statusSchema = z.object({ id: z.string().uuid(), status: z.enum(["open", "done", "dismissed"]) });
export async function setReminderStatus(input: unknown): Promise<ActionResult> {
  const result = await runAction(statusSchema, input, (value) => setReminderStatusForUser(value.id, value.status), "Reminder updated.");
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
