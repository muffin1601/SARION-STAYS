"use client";

import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { login, requestPasswordReset, updatePassword, type AuthState } from "./actions";
import { Button } from "@/components/ui/button";

const initialState: AuthState = {};

/** Password input with an eye button to show or hide what was typed. */
function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return <div className="password-input">
    <input {...props} type={visible ? "text" : "password"} />
    <button type="button" className="icon-button" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
  </div>;
}

export function LoginForm() {
  const [state, action, pending] = useActionState(login, initialState);
  return <form action={action} className="auth-form">
    <div className="field"><label htmlFor="email">Email address</label><input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" autoFocus required /></div>
    <div className="field"><label htmlFor="password">Password</label><PasswordInput id="password" name="password" autoComplete="current-password" required /></div>
    <div className="auth-meta"><span /><Link href="/forgot-password">Forgot password?</Link></div>
    {state.error ? <p className="field-error" role="alert">{state.error}</p> : null}
    <Button disabled={pending}>{pending ? "Signing in…" : "Sign in securely"}</Button>
  </form>;
}

export function ResetRequestForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initialState);
  return <form action={action} className="auth-form">
    <div className="field"><label htmlFor="email">Email address</label><input id="email" name="email" type="email" autoComplete="email" required /></div>
    {state.error ? <p className="field-error" role="alert">{state.error}</p> : null}{state.success ? <p className="conflict-box ok" role="status">{state.success}</p> : null}
    <Button disabled={pending}>{pending ? "Sending…" : "Send reset link"}</Button>
    <Link className="button button-secondary" href="/login">Back to sign in</Link>
  </form>;
}

export function NewPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, initialState);
  return <form action={action} className="auth-form">
    <div className="field"><label htmlFor="password">New password</label><PasswordInput id="password" name="password" minLength={10} autoComplete="new-password" required /></div>
    {state.error ? <p className="field-error" role="alert">{state.error}</p> : null}{state.success ? <p role="status">{state.success} <Link href="/dashboard">Continue to the dashboard →</Link></p> : null}
    <Button disabled={pending || Boolean(state.success)}>{pending ? "Updating…" : "Update password"}</Button>
  </form>;
}
