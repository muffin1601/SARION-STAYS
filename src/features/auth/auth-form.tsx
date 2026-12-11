"use client";

import { useActionState } from "react";
import Link from "next/link";
import { login, requestPasswordReset, updatePassword, type AuthState } from "./actions";
import { Button } from "@/components/ui/button";

const initialState: AuthState = {};

export function LoginForm() {
  const [state, action, pending] = useActionState(login, initialState);
  return <form action={action} className="auth-form">
    <div className="field"><label htmlFor="email">Email address</label><input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" autoFocus required /></div>
    <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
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
    <div className="field"><label htmlFor="password">New password</label><input id="password" name="password" type="password" minLength={10} autoComplete="new-password" required /></div>
    {state.error ? <p className="field-error" role="alert">{state.error}</p> : null}{state.success ? <p role="status">{state.success} <Link href="/dashboard">Continue to the dashboard →</Link></p> : null}
    <Button disabled={pending || Boolean(state.success)}>{pending ? "Updating…" : "Update password"}</Button>
  </form>;
}
