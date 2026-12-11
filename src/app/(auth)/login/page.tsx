import { AuthLayout } from "@/components/auth/auth-layout";
import { LoginForm } from "@/features/auth/auth-form";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata = { title: "Sign in" };
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <AuthLayout><div className="auth-box"><p className="eyebrow">Private staff access</p><h2>Welcome back</h2><p>Sign in to manage Sarion Stays properties and operations.</p>{error === "link" ? <p className="field-error" role="alert" style={{ marginBottom: 14 }}>That email link is invalid or has expired. Request a new password-reset email, or ask an administrator to resend your invitation.</p> : null}<LoginForm />{!isSupabaseConfigured() ? <div className="auth-note"><strong>Setup required.</strong> Add the Supabase variables from <code>.env.example</code> to enable secure sign-in.</div> : null}</div></AuthLayout>;
}
