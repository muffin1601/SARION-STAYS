import { AuthLayout } from "@/components/auth/auth-layout";
import { ResetRequestForm } from "@/features/auth/auth-form";
export const metadata = { title: "Reset password" };
export default function ForgotPage(){return <AuthLayout><div className="auth-box"><p className="eyebrow">Account recovery</p><h2>Reset your password</h2><p>Enter your staff email and we’ll send a secure recovery link.</p><ResetRequestForm /></div></AuthLayout>}
