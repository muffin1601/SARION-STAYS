"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Plus, RotateCcw, X } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toast, useAction } from "@/features/shared/use-action";
import { formatDateTime } from "@/lib/operations/dates";
import { reminderCategories } from "@/lib/validations/operations";
import { createReminder, setReminderStatus } from "./actions";

type Item = { id: string; title: string; notes: string | null; category: string; dueAt: string; overdue: boolean; status: string; assignedToId: string | null; assignedTo: string | null; property: string | null; reservation: { id: string; reference: string } | null; enquiry: { id: string; name: string } | null };

export function ReminderBoard({ items, timezone, canWrite, userId, options }: { items: Item[]; timezone: string; canWrite: boolean; userId: string; options: { properties: { id: string; name: string }[]; staff: { id: string; name: string }[]; today: string } | null }) {
  const { pending, message, run } = useAction();
  const [adding, setAdding] = useState(false);
  return <div className="ops-stack">
    {canWrite && options ? (adding ? <form className="card panel inline-form" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; run(() => createReminder(Object.fromEntries(new FormData(form))), () => { setAdding(false); form.reset(); }); }}>
      <h2>New reminder</h2>
      <div className="form-grid">
        <div className="field full"><label htmlFor="title">Title</label><input id="title" name="title" required maxLength={200} placeholder="Call guest to confirm airport pickup" /></div>
        <div className="field"><label htmlFor="dueOn">Due date</label><input id="dueOn" name="dueOn" type="date" required defaultValue={options.today} /></div>
        <div className="field"><label htmlFor="dueTime">Time</label><input id="dueTime" name="dueTime" type="time" required defaultValue="09:00" /></div>
        <div className="field"><label htmlFor="category">Category</label><select id="category" name="category" defaultValue="general">{Object.entries(reminderCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="field"><label htmlFor="assignedToId">Assign to</label><select id="assignedToId" name="assignedToId" defaultValue={userId}><option value="">Anyone</option>{options.staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></div>
        {options.properties.length ? <div className="field"><label htmlFor="propertyId">Property (optional)</label><select id="propertyId" name="propertyId" defaultValue=""><option value="">Not property-specific</option>{options.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</select></div> : null}
        <div className="field full"><label htmlFor="notes">Notes</label><textarea id="notes" name="notes" maxLength={2000} /></div>
      </div>
      <div className="inline-actions"><button type="button" className="button button-secondary button-sm" onClick={() => setAdding(false)}>Cancel</button><button className="button button-primary button-sm" disabled={pending}>Add reminder</button></div>
    </form> : <div><button type="button" className="button button-primary" onClick={() => setAdding(true)}><Plus size={16} />New reminder</button></div>) : null}
    {items.length ? <div className="list-rows">{items.map((item) => <div key={item.id} className={`list-row ${item.overdue ? "overdue" : ""}`}>
      <div><strong>{item.title}</strong><small>{formatDateTime(item.dueAt, timezone)} · {reminderCategories[item.category] ?? item.category}{item.assignedTo ? ` · ${item.assignedTo}` : " · Anyone"}{item.property ? ` · ${item.property}` : ""}</small>{item.notes ? <small style={{ display: "block", marginTop: 4 }}>{item.notes}</small> : null}{item.reservation ? <small style={{ display: "block" }}><Link className="text-link" href={`/reservations/${item.reservation.id}`}>{item.reservation.reference}</Link></small> : item.enquiry ? <small style={{ display: "block" }}><Link className="text-link" href={`/enquiries/${item.enquiry.id}`}>Enquiry: {item.enquiry.name}</Link></small> : null}</div>
      <div className="row-actions">{item.overdue ? <StatusBadge status="overdue" /> : <StatusBadge status={item.status} />}{(canWrite || item.assignedToId === userId) ? (item.status === "open" ? <><button type="button" className="button button-secondary button-sm" disabled={pending} onClick={() => run(() => setReminderStatus({ id: item.id, status: "done" }))}><Check size={14} />Done</button><button type="button" className="button button-ghost button-sm" disabled={pending} aria-label="Dismiss" onClick={() => run(() => setReminderStatus({ id: item.id, status: "dismissed" }))}><X size={14} /></button></> : <button type="button" className="button button-ghost button-sm" disabled={pending} onClick={() => run(() => setReminderStatus({ id: item.id, status: "open" }))}><RotateCcw size={14} />Reopen</button>) : null}</div>
    </div>)}</div> : <div className="card empty-state"><h3>Nothing to show</h3><p>Reminders are created automatically for arrivals, balances and enquiry follow-ups, or add your own.</p></div>}
    <Toast message={message} />
  </div>;
}
