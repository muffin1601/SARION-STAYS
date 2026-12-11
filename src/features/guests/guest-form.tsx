"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createGuest, updateGuest } from "./actions";

export type GuestValues = { fullName: string; email: string | null; phone: string | null; country: string | null; city: string | null; address: string | null; idType: string | null; idNumber: string | null; dateOfBirth: string | null; notes: string | null; isVip: boolean; marketingOptIn: boolean };

export function GuestForm({ id, initial, readOnly }: { id?: string; initial?: GuestValues; readOnly?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const value = (key: keyof GuestValues) => (initial?.[key] as string | null | undefined) ?? "";
  const submit = (form: HTMLFormElement) => {
    const data = Object.fromEntries(new FormData(form));
    start(async () => {
      const result = id ? await updateGuest(id, data) : await createGuest(data);
      setFeedback({ text: result.ok ? result.message || "Saved." : result.error || "Could not save.", error: !result.ok });
      if (result.ok && !id && result.id) router.push(`/guests/${result.id}`);
      if (result.ok) router.refresh();
    });
  };
  return <form className="form-shell card" onSubmit={(event) => { event.preventDefault(); submit(event.currentTarget); }}>
    <fieldset disabled={readOnly} style={{ border: 0, margin: 0, padding: 0 }}>
      <section className="form-section"><h2>Contact</h2><p>Phone or email lets the team reach the guest before arrival.</p><div className="form-grid">
        <div className="field full"><label htmlFor="fullName">Full name</label><input id="fullName" name="fullName" required maxLength={160} defaultValue={value("fullName")} placeholder="As on ID" autoComplete="off" /></div>
        <div className="field"><label htmlFor="phone">Phone</label><input id="phone" name="phone" type="tel" maxLength={40} defaultValue={value("phone")} placeholder="+91 98xxx xxxxx" /></div>
        <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" maxLength={254} defaultValue={value("email")} placeholder="guest@example.com" /></div>
        <div className="field"><label htmlFor="city">City</label><input id="city" name="city" maxLength={80} defaultValue={value("city")} /></div>
        <div className="field"><label htmlFor="country">Country</label><input id="country" name="country" maxLength={80} defaultValue={value("country")} /></div>
        <div className="field full"><label htmlFor="address">Address</label><textarea id="address" name="address" maxLength={500} defaultValue={value("address")} /></div>
      </div></section>
      <section className="form-section"><h2>Identity &amp; preferences</h2><p>ID details support guest registration requirements. Only record what you need.</p><div className="form-grid">
        <div className="field"><label htmlFor="idType">ID type</label><select id="idType" name="idType" defaultValue={value("idType")}><option value="">Not recorded</option><option value="aadhaar">Aadhaar</option><option value="passport">Passport</option><option value="driving_licence">Driving licence</option><option value="voter_id">Voter ID</option><option value="other">Other</option></select></div>
        <div className="field"><label htmlFor="idNumber">ID number</label><input id="idNumber" name="idNumber" maxLength={80} defaultValue={value("idNumber")} autoComplete="off" /></div>
        <div className="field"><label htmlFor="dateOfBirth">Date of birth</label><input id="dateOfBirth" name="dateOfBirth" type="date" defaultValue={value("dateOfBirth")} /></div>
        <div className="field" style={{ justifyContent: "flex-end", gap: 10 }}><label className="checkbox-row"><input type="checkbox" name="isVip" defaultChecked={initial?.isVip} /><span>VIP guest</span></label><label className="checkbox-row"><input type="checkbox" name="marketingOptIn" defaultChecked={initial?.marketingOptIn} /><span>Agreed to receive offers</span></label></div>
        <div className="field full"><label htmlFor="notes">Notes</label><textarea id="notes" name="notes" maxLength={4000} defaultValue={value("notes")} placeholder="Preferences, allergies, previous feedback…" /></div>
      </div></section>
    </fieldset>
    {feedback ? <p className={`form-feedback ${feedback.error ? "danger-text" : "positive-text"}`} role={feedback.error ? "alert" : "status"}>{feedback.text}</p> : null}
    {readOnly ? null : <div className="form-actions"><Link className="button button-secondary" href="/guests">Back</Link><button className="button button-primary" disabled={pending}>{pending ? "Saving…" : id ? "Save guest" : "Create guest"}</button></div>}
  </form>;
}
