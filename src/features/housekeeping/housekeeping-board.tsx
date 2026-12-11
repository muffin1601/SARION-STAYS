"use client";
import { askConfirm, askText } from "@/components/ui/dialogs";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Play, Plus, RotateCcw, XCircle } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toast, useAction } from "@/features/shared/use-action";
import { formatDate } from "@/lib/operations/dates";
import { housekeepingTaskTypes } from "@/lib/validations/operations";
import { assignHousekeepingTask, createHousekeepingTask, updateHousekeepingStatus } from "./actions";

type Task = { id: string; title: string; taskType: string; priority: string; status: string; scheduledOn: string; carriedOver: boolean; notes: string | null; completionNotes: string | null; assignedToId: string | null; assignedTo: string | null; property: { id: string; name: string }; unit: string | null; reservation: { id: string; reference: string } | null; canUpdate: boolean };
type PropertyOption = { id: string; name: string; units: { id: string; name: string; code: string }[] };

export function HousekeepingBoard({ tasks, date, canManage, properties, staff }: { tasks: Task[]; date: string; canManage: boolean; properties: PropertyOption[]; staff: { id: string; name: string }[] }) {
  const { pending, message, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [propertyId, setPropertyId] = useState(properties[0]?.id ?? "");
  const units = properties.find((property) => property.id === propertyId)?.units ?? [];
  const setStatus = (id: string, status: string, completionNotes?: string) => run(() => updateHousekeepingStatus({ id, status, completionNotes }));
  return <div className="ops-stack">
    {canManage ? (adding ? <form className="card panel inline-form" onSubmit={(event) => { event.preventDefault(); const form = event.currentTarget; run(() => createHousekeepingTask(Object.fromEntries(new FormData(form))), () => setAdding(false)); }}>
      <h2>New task</h2>
      <div className="form-grid">
        <div className="field"><label htmlFor="hk-property">Property</label><select id="hk-property" name="propertyId" required value={propertyId} onChange={(event) => setPropertyId(event.target.value)}>{properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</select></div>
        <div className="field"><label htmlFor="hk-unit">Unit</label><select id="hk-unit" name="unitId" defaultValue="" key={propertyId}><option value="">Common area / whole property</option>{units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.code}</option>)}</select></div>
        <div className="field"><label htmlFor="hk-type">Type</label><select id="hk-type" name="taskType" defaultValue="deep_clean">{Object.entries(housekeepingTaskTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="field"><label htmlFor="hk-title">Title</label><input id="hk-title" name="title" required maxLength={200} placeholder="Deep clean before weekend" /></div>
        <div className="field"><label htmlFor="hk-date">Scheduled for</label><input id="hk-date" name="scheduledOn" type="date" required defaultValue={date} /></div>
        <div className="field"><label htmlFor="hk-priority">Priority</label><select id="hk-priority" name="priority" defaultValue="normal"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></div>
        <div className="field"><label htmlFor="hk-assignee">Assign to</label><select id="hk-assignee" name="assignedToId" defaultValue=""><option value="">Unassigned (anyone can claim)</option>{staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></div>
        <div className="field full"><label htmlFor="hk-notes">Notes</label><textarea id="hk-notes" name="notes" maxLength={2000} /></div>
      </div>
      <div className="inline-actions"><button type="button" className="button button-secondary button-sm" onClick={() => setAdding(false)}>Cancel</button><button className="button button-primary button-sm" disabled={pending || !propertyId}>Create task</button></div>
    </form> : <div><button type="button" className="button button-primary" onClick={() => setAdding(true)} disabled={!properties.length}><Plus size={16} />New task</button></div>) : null}
    {tasks.length ? <div className="task-board">{tasks.map((task) => <article key={task.id} className={`card task-card ${task.priority === "urgent" ? "urgent" : task.priority === "high" ? "high" : ""}`}>
      <div>
        <h3>{task.unit ? `${task.unit} — ` : ""}{task.title}</h3>
        <p>{task.property.name} · {housekeepingTaskTypes[task.taskType] ?? task.taskType} · {formatDate(task.scheduledOn)}{task.carriedOver ? " (carried over)" : ""}{task.reservation ? <> · <Link className="text-link" href={`/reservations/${task.reservation.id}`}>{task.reservation.reference}</Link></> : null}</p>
        {task.notes ? <p>{task.notes}</p> : null}{task.completionNotes ? <p>Completion note: {task.completionNotes}</p> : null}
        <div className="task-meta"><StatusBadge status={task.status} />{task.priority !== "normal" ? <StatusBadge status={task.priority} label={`${task.priority} priority`} /> : null}{canManage ? <select className="select" style={{ height: 28, fontSize: 12 }} aria-label="Assignee" value={task.assignedToId ?? ""} disabled={pending} onChange={(event) => run(() => assignHousekeepingTask({ id: task.id, assignedToId: event.target.value }))}><option value="">Unassigned</option>{staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select> : <span className="muted" style={{ fontSize: 12 }}>{task.assignedTo ?? "Unassigned"}</span>}</div>
      </div>
      {task.canUpdate ? <div className="action-bar">
        {task.status === "pending" ? <button type="button" className="button button-secondary button-sm" disabled={pending} onClick={() => setStatus(task.id, "in_progress")}><Play size={14} />Start</button> : null}
        {task.status === "pending" || task.status === "in_progress" ? <button type="button" className="button button-primary button-sm" disabled={pending} onClick={async () => { const note = await askText({ title: "Complete task", message: "Add a note for the team if anything needs follow-up.", label: "Note (optional)", placeholder: "e.g. Replaced towels, low on soap", confirmLabel: "Mark complete" }); if (note === null) return; setStatus(task.id, "completed", note || undefined); }}><CheckCircle2 size={14} />Complete</button> : null}
        {(task.status === "completed" || task.status === "cancelled") && canManage ? <button type="button" className="button button-ghost button-sm" disabled={pending} onClick={() => setStatus(task.id, "pending")}><RotateCcw size={14} />Reopen</button> : null}
        {canManage && (task.status === "pending" || task.status === "in_progress") ? <button type="button" className="button button-ghost button-sm" disabled={pending} aria-label="Cancel task" onClick={async () => { if (await askConfirm({ title: "Cancel this task?", message: "It will be removed from the active board.", confirmLabel: "Cancel task", danger: true })) setStatus(task.id, "cancelled"); }}><XCircle size={14} /></button> : null}
      </div> : null}
    </article>)}</div> : <div className="card empty-state"><h3>No tasks</h3><p>Turnover cleans are created automatically for every reservation&apos;s departure date. Add one-off tasks as needed.</p></div>}
    <Toast message={message} />
  </div>;
}
