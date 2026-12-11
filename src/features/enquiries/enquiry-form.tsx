"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { enquirySources } from "@/lib/validations/operations";
import { createEnquiry, updateEnquiry } from "./actions";

type PropertyOption = { id: string; name: string; units: { id: string; name: string; code: string }[] };
type Staff = { id: string; name: string };
export type EnquiryValues = { name: string; email: string; phone: string; propertyId: string; unitId: string; source: string; status: string; checkIn: string; checkOut: string; adults: number; children: number; budget: string; message: string; notes: string; assignedToId: string; followUpOn: string; lostReason: string };

export const emptyEnquiry: EnquiryValues = { name: "", email: "", phone: "", propertyId: "", unitId: "", source: "phone", status: "new", checkIn: "", checkOut: "", adults: 2, children: 0, budget: "", message: "", notes: "", assignedToId: "", followUpOn: "", lostReason: "" };

export function EnquiryForm({ id, initial, properties, staff, readOnly }: { id?: string; initial: EnquiryValues; properties: PropertyOption[]; staff: Staff[]; readOnly?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const [propertyId, setPropertyId] = useState(initial.propertyId);
  const [status, setStatus] = useState(initial.status);
  const units = properties.find((property) => property.id === propertyId)?.units ?? [];
  const submit = (form: HTMLFormElement) => {
    const data = Object.fromEntries(new FormData(form));
    start(async () => {
      const result = id ? await updateEnquiry(id, data) : await createEnquiry(data);
      setFeedback({ text: result.ok ? result.message || "Saved." : result.error || "Could not save.", error: !result.ok });
      if (result.ok && !id && result.id) router.push(`/enquiries/${result.id}`);
      if (result.ok) router.refresh();
    });
  };
  return <form className="form-shell card" onSubmit={(event) => { event.preventDefault(); submit(event.currentTarget); }}>
    <fieldset disabled={readOnly} style={{ border: 0, margin: 0, padding: 0 }}>
      <section className="form-section"><h2>Enquirer</h2><p>An email address or phone number is required.</p><div className="form-grid">
        <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" required maxLength={160} defaultValue={initial.name} /></div>
        <div className="field"><label htmlFor="source">Came in via</label><select id="source" name="source" defaultValue={initial.source}>{Object.entries(enquirySources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="field"><label htmlFor="phone">Phone</label><input id="phone" name="phone" type="tel" maxLength={40} defaultValue={initial.phone} /></div>
        <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" maxLength={254} defaultValue={initial.email} /></div>
        <div className="field full"><label htmlFor="message">What they asked</label><textarea id="message" name="message" maxLength={4000} defaultValue={initial.message} /></div>
      </div></section>
      <section className="form-section"><h2>Requested stay</h2><p>Optional; prefilled into the reservation when converted.</p><div className="form-grid">
        <div className="field"><label htmlFor="propertyId">Property</label><select id="propertyId" name="propertyId" value={propertyId} onChange={(event) => setPropertyId(event.target.value)}><option value="">Any / not decided</option>{properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</select></div>
        <div className="field"><label htmlFor="unitId">Unit</label><select id="unitId" name="unitId" defaultValue={initial.unitId} key={propertyId}><option value="">Any unit</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.code}</option>)}</select></div>
        <div className="field"><label htmlFor="checkIn">Check-in</label><input id="checkIn" name="checkIn" type="date" defaultValue={initial.checkIn} /></div>
        <div className="field"><label htmlFor="checkOut">Check-out</label><input id="checkOut" name="checkOut" type="date" defaultValue={initial.checkOut} /></div>
        <div className="field"><label htmlFor="adults">Adults</label><input id="adults" name="adults" type="number" min={1} max={50} defaultValue={initial.adults} /></div>
        <div className="field"><label htmlFor="children">Children</label><input id="children" name="children" type="number" min={0} max={50} defaultValue={initial.children} /></div>
        <div className="field"><label htmlFor="budget">Budget / quoted amount</label><input id="budget" name="budget" type="number" min={0} step="0.01" defaultValue={initial.budget} /></div>
      </div></section>
      <section className="form-section"><h2>Pipeline</h2><p>Setting a follow-up date creates a reminder for the assignee.</p><div className="form-grid">
        <div className="field"><label htmlFor="status">Status</label><select id="status" name="status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="new">New</option><option value="contacted">Contacted</option><option value="quoted">Quoted</option><option value="lost">Lost</option></select></div>
        <div className="field"><label htmlFor="assignedToId">Assigned to</label><select id="assignedToId" name="assignedToId" defaultValue={initial.assignedToId}><option value="">Unassigned</option>{staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></div>
        <div className="field"><label htmlFor="followUpOn">Follow up on</label><input id="followUpOn" name="followUpOn" type="date" defaultValue={initial.followUpOn} /></div>
        {status === "lost" ? <div className="field"><label htmlFor="lostReason">Why was it lost?</label><input id="lostReason" name="lostReason" required maxLength={240} defaultValue={initial.lostReason} placeholder="Price, dates unavailable…" /></div> : null}
        <div className="field full"><label htmlFor="notes">Internal notes</label><textarea id="notes" name="notes" maxLength={4000} defaultValue={initial.notes} /></div>
      </div></section>
    </fieldset>
    {feedback ? <p className={feedback.error ? "field-error" : "positive-text"} role={feedback.error ? "alert" : "status"} style={{ padding: "0 24px 12px", fontSize: 13 }}>{feedback.text}</p> : null}
    {readOnly ? null : <div className="form-actions"><Link className="button button-secondary" href="/enquiries">Back</Link><button className="button button-primary" disabled={pending}>{pending ? "Saving…" : id ? "Save enquiry" : "Create enquiry"}</button></div>}
  </form>;
}
