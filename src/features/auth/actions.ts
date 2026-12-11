"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

export type AuthState = { error?: string; success?: string };

export async function login(_: AuthState, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured()) return { error: "Connect Supabase before signing in." };
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  if (!email || !password) return { error: "Email and password are required." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password }).catch((e) => ({ error: e }));
  if (error && (!("status" in error) || !error.status)) return { error: "Cannot reach the sign-in server. Check the Supabase project in .env.local." };
  if (error) return { error: "The email or password is incorrect." };
  redirect("/dashboard");
}

export async function logout() {
  if (isSupabaseConfigured()) { const supabase = await createClient(); await supabase.auth.signOut(); }
  redirect("/login");
}

export async function requestPasswordReset(_: AuthState, formData: FormData): Promise<AuthState> {
  if (!isSupabaseConfigured()) return { error: "Connect Supabase before requesting a reset." };
  const email = String(formData.get("email") || "").trim();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${appUrl}/auth/confirm?next=/reset-password` });
  return { success: "If that account exists, a password-reset email has been sent." };
}

export async function updatePassword(_: AuthState, formData: FormData): Promise<AuthState> {
  const password = String(formData.get("password") || "");
  if (password.length < 10) return { error: "Use at least 10 characters." };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "Password could not be updated. Request a new link and try again." };
  return { success: "Password updated successfully." };
}
