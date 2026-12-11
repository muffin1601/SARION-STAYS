import { AuthLayout } from "@/components/auth/auth-layout";
import { NewPasswordForm } from "@/features/auth/auth-form";
import { SessionFromLink } from "@/features/auth/session-from-link";

export const metadata = { title: "Choose a new password" };

export default function ResetPage() {
  return <AuthLayout><div className="auth-box"><p className="eyebrow">Account security</p><h2>Choose your password</h2><p>Use a unique password with at least 10 characters. New team members set their first password here.</p><SessionFromLink /><NewPasswordForm /></div></AuthLayout>;
}
