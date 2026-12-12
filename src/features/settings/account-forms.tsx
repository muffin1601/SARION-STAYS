"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { changeMyPassword, updateMyProfile, type AccountState } from "./account-actions";

function Feedback({ state }: { state: AccountState }) {
  if (state.error) return <p className="form-feedback danger-text" role="alert">{state.error}</p>;
  if (state.success) return <p className="form-feedback positive-text" role="status">{state.success}</p>;
  return null;
}

export function ProfileForm({ initial }: { initial: { fullName: string; phone: string; email: string } }) {
  const [state, action, pending] = useActionState(updateMyProfile, {} as AccountState);
  return <form action={action} className="card form-shell">
    <section className="form-section">
      <h2>Your details</h2><p>Your name appears in the top bar and on records you create.</p>
      <div className="form-grid">
        <div className="field"><label htmlFor="profile-fullName">Full name</label><input id="profile-fullName" name="fullName" required minLength={2} maxLength={120} autoComplete="name" defaultValue={initial.fullName} /></div>
        <div className="field"><label htmlFor="profile-phone">Phone</label><input id="profile-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" defaultValue={initial.phone} placeholder="+91 …" /></div>
        <div className="field full"><label>Sign-in email</label><div className="field-static"><Mail size={16} />{initial.email}</div><small>This is the email you sign in with. It cannot be changed here.</small></div>
      </div>
    </section>
    <Feedback state={state} />
    <div className="form-actions"><Button disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button></div>
  </form>;
}

function PasswordField({ id, name, label, autoComplete, hint }: { id: string; name: string; label: string; autoComplete: string; hint?: string }) {
  const [visible, setVisible] = useState(false);
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    <div className="password-input">
      <input id={id} name={name} type={visible ? "text" : "password"} required autoComplete={autoComplete} minLength={name === "currentPassword" ? undefined : 10} maxLength={72} />
      <button type="button" className="icon-button" onClick={() => setVisible(!visible)} aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
    </div>
    {hint ? <small>{hint}</small> : null}
  </div>;
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changeMyPassword, {} as AccountState);
  const form = useRef<HTMLFormElement>(null);
  // Clear the fields once the change has gone through, so passwords are not left on screen.
  useEffect(() => { if (state.success) form.current?.reset(); }, [state]);
  return <form ref={form} action={action} className="card form-shell">
    <section className="form-section">
      <h2>Change password</h2><p>Enter your current password, then choose a new one.</p>
      <div className="form-grid">
        <PasswordField id="pw-current" name="currentPassword" label="Current password" autoComplete="current-password" />
        <div className="field" aria-hidden />
        <PasswordField id="pw-new" name="newPassword" label="New password" autoComplete="new-password" hint="At least 10 characters." />
        <PasswordField id="pw-confirm" name="confirmPassword" label="Confirm new password" autoComplete="new-password" />
      </div>
    </section>
    <Feedback state={state} />
    <div className="form-actions"><Button disabled={pending}>{pending ? "Changing…" : "Change password"}</Button></div>
  </form>;
}
