"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/env";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma/client";
import { createClient } from "@/lib/supabase/server";

export type AccountState = { error?: string; success?: string };

const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name (at least 2 characters).").max(120, "Use at most 120 characters for your name."),
  phone: z.string().trim().max(40, "Use at most 40 characters for the phone number.").regex(/^[0-9+()\-.\s]*$/, "Use digits, spaces and + ( ) - only for the phone number."),
});

/** Saves the signed-in user's name and phone to their sign-in account (shown in the top bar) and their profile record. */
export async function updateMyProfile(_: AccountState, form: FormData): Promise<AccountState> {
  if (!isSupabaseConfigured()) return { error: "Connect Supabase before editing your profile." };
  const parsed = profileSchema.safeParse({ fullName: form.get("fullName") ?? "", phone: form.get("phone") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { fullName, phone } = parsed.data;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Your session has ended. Sign in again." };

  const { error } = await supabase.auth.updateUser({ data: { full_name: fullName, phone: phone || null } });
  if (error) return { error: "Your profile could not be saved. Try again." };
  if (isPrismaConfigured()) {
    await getPrisma().profile.updateMany({ where: { id: user.id }, data: { fullName, phone: phone || null, updatedAt: new Date() } }).catch(() => undefined);
  }
  revalidatePath("/", "layout");
  return { success: "Profile saved." };
}

const passwordSchema = z.object({
  currentPassword: z.string().min(1, "Enter your current password."),
  newPassword: z.string().min(10, "Use at least 10 characters for the new password.").max(72, "Use at most 72 characters for the new password."),
  confirmPassword: z.string(),
}).refine((value) => value.newPassword === value.confirmPassword, { message: "The new passwords do not match.", path: ["confirmPassword"] })
  .refine((value) => value.newPassword !== value.currentPassword, { message: "Choose a new password that differs from the current one.", path: ["newPassword"] });

/** Changes the signed-in user's password after confirming their current one. */
export async function changeMyPassword(_: AccountState, form: FormData): Promise<AccountState> {
  if (!isSupabaseConfigured()) return { error: "Connect Supabase before changing your password." };
  const parsed = passwordSchema.safeParse({ currentPassword: form.get("currentPassword") ?? "", newPassword: form.get("newPassword") ?? "", confirmPassword: form.get("confirmPassword") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Your session has ended. Sign in again." };

  const check = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.currentPassword });
  if (check.error) return { error: check.error.status ? "Your current password is incorrect." : "Cannot reach the sign-in server. Try again." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.newPassword });
  if (error) return { error: /weak|pwned|leaked/i.test(error.message) ? "That password is too easy to guess. Choose a stronger one." : "Your password could not be changed. Try again." };
  return { success: "Password changed. Use the new password next time you sign in." };
}
