"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionResult } from "@/features/shared/action-result";
import { createEnquiryForUser, updateEnquiryForUser } from "@/lib/database/repositories/enquiries";
import { enquirySchema } from "@/lib/validations/operations";

export async function createEnquiry(input: unknown): Promise<ActionResult> {
  const result = await runAction(enquirySchema, input, createEnquiryForUser, "Enquiry saved.");
  if (result.ok) { revalidatePath("/enquiries"); revalidatePath("/reminders"); }
  return result;
}

export async function updateEnquiry(id: string, input: unknown): Promise<ActionResult> {
  const result = await runAction(enquirySchema, input, (value) => updateEnquiryForUser(id, value), "Enquiry updated.");
  if (result.ok) { revalidatePath("/enquiries"); revalidatePath(`/enquiries/${id}`); revalidatePath("/reminders"); }
  return result;
}
