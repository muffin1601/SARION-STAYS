"use client";

import Link from "next/link";
import { useState } from "react";
import { BrushCleaning, CheckCircle2, Play, Plus, RotateCcw, XCircle } from "lucide-react";
import { askConfirm } from "@/components/ui/dialogs";
import { Modal } from "@/components/ui/modal";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toast, useAction } from "@/features/shared/use-action";
import { formatDate } from "@/lib/operations/dates";
import { createHousekeepingTask, updateHousekeepingStatus } from "./actions";

type Task = { id: string; title: string; status: string; scheduledOn: string; overdue: boolean; notes: string | null; completionNotes: string | null; assignedTo: string | null; property: { id: string; name: string }; unit: string | null; reservation: { id: string; reference: string; guest: string } | null; canUpdate: boolean };
type PropertyOption = { id: string; name: string; units: { id: string; name: string; code: string }[] };

const statusLabels: Record<string, string> = { pending: "Pending", in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" };
const emptyText: Record<string, string> = {
  today: "Nothing to clean today.",
  upcoming: "No cleaning planned yet. Tasks appear here when bookings are made.",
  pending: "All caught up. No open tasks.",
  completed: "Finished tasks will show here.",
};

export function HousekeepingBoard({ tasks, view, today, canManage, properties, staff }: { tasks: Task[]; view: string; today: string; canManage: boolean; properties: PropertyOption[]; staff: { id: string; name: string }[] }) {
  const { pending, message, run } = useAction();
  const [adding, setAdding] = useState(false);
  const property = properties[0];
  const setStatus = (id: string, status: string) => run(() => updateHousekeepingStatus({ id, status }));
  const dateLabel = (date: string) => (date === today ? "Today" : formatDate(date));

  return <div className="ops-stack">
    {canManage ? <div><button type="button" className="button button-primary" onClick={() => setAdding(true)} disabled={!property}><Plus size={16} />Add task</button></div> : null}
    {adding && property ? <Modal title="Add a task" description="For example a deep clean, laundry or a repair." onClose={() => setAdding(false)}>
      <form onSubmit={(event) => { event.preventDefault(); if (pending) return; const form = event.currentTarget; run(() => createHousekeepingTask({ ...Object.fromEntries(new FormData(form)), propertyId: property.id, unitId: property.units.length === 1 ? property.units[0].id : "", taskType: "other", priority: "normal" }), () => setAdding(false)); }}>
        <div className="form-grid">
          <div className="field full"><label htmlFor="hk-title">What needs doing</label><input id="hk-title" name="title" required maxLength={200} placeholder="e.g. Deep clean, change curtains" /></div>
          <div className="field"><label htmlFor="hk-date">When</label><input id="hk-date" name="scheduledOn" type="date" required defaultValue={today} /></div>
          {staff.length > 1 ? <div className="field"><label htmlFor="hk-assignee">Who (optional)</label><select id="hk-assignee" name="assignedToId" defaultValue=""><option value="">Anyone</option>{staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></div> : null}
          <div className="field full"><label htmlFor="hk-notes">Notes (optional)</label><textarea id="hk-notes" name="notes" maxLength={2000} /></div>
        </div>
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setAdding(false)}>Cancel</button><button className="button button-primary" disabled={pending}>{pending ? "Saving…" : "Add task"}</button></div>
      </form>
    </Modal> : null}

    {tasks.length ? <div className="task-list">{tasks.map((task) => <article key={task.id} className={`card task-row status-${task.status}${task.overdue ? " overdue" : ""}`}>
      <div className="task-main">
        <span className="task-icon" aria-hidden><BrushCleaning size={17} /></span>
        <div>
          <h3>{task.reservation && /^Turnover after /.test(task.title) ? `Clean after ${task.reservation.guest} leaves` : task.title}</h3>
          <p>{task.overdue ? <strong className="danger-text">Overdue · </strong> : null}{dateLabel(task.scheduledOn)}{task.reservation ? <> · <Link className="text-link" href={`/reservations/${task.reservation.id}`}>View booking</Link></> : null}{task.assignedTo && staff.length > 1 ? ` · ${task.assignedTo}` : ""}</p>
          {task.notes ? <p className="muted">{task.notes}</p> : null}
          {task.completionNotes ? <p className="muted">Note: {task.completionNotes}</p> : null}
        </div>
      </div>
      <div className="task-side">
        <StatusBadge status={task.status} label={statusLabels[task.status] ?? task.status} />
        {task.canUpdate ? <div className="action-bar">
          {task.status === "pending" ? <button type="button" className="button button-secondary button-sm" disabled={pending} onClick={() => setStatus(task.id, "in_progress")}><Play size={14} />Start</button> : null}
          {task.status === "pending" || task.status === "in_progress" ? <button type="button" className="button button-primary button-sm" disabled={pending} onClick={() => setStatus(task.id, "completed")}><CheckCircle2 size={14} />Done</button> : null}
          {(task.status === "completed" || task.status === "cancelled") && canManage ? <button type="button" className="button button-ghost button-sm" disabled={pending} onClick={() => setStatus(task.id, "pending")}><RotateCcw size={14} />Reopen</button> : null}
          {canManage && (task.status === "pending" || task.status === "in_progress") ? <button type="button" className="button button-ghost button-sm" disabled={pending} aria-label="Remove task" title="Remove task" onClick={async () => { if (await askConfirm({ title: "Remove this task?", message: "It will be marked as cancelled.", confirmLabel: "Remove", danger: true })) setStatus(task.id, "cancelled"); }}><XCircle size={14} /></button> : null}
        </div> : null}
      </div>
    </article>)}</div> : <div className="card empty-state"><div className="empty-icon"><BrushCleaning size={22} /></div><h3>{view === "completed" ? "No completed tasks" : "Nothing to do"}</h3><p>{emptyText[view]}</p></div>}
    <Toast message={message} />
  </div>;
}
