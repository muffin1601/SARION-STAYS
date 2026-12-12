"use client";
import { askConfirm, askText } from "@/components/ui/dialogs";

import { useState } from "react";
import { Ban, CheckCircle2, LogIn, LogOut, Plus, UserX } from "lucide-react";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toast, useAction } from "@/features/shared/use-action";
import { formatMoney } from "@/lib/operations/money";
import { formatDate } from "@/lib/operations/dates";
import { allowedReservationActions, type ReservationAction, type ReservationStatusValue } from "@/lib/operations/reservations";
import { paymentMethods } from "@/lib/validations/operations";
import { changeReservationStatus, recordPayment, voidPayment } from "./actions";

const actionMeta: Record<ReservationAction, { label: string; icon: typeof LogIn; variant: string }> = {
  confirm: { label: "Confirm", icon: CheckCircle2, variant: "button-primary" },
  check_in: { label: "Check in", icon: LogIn, variant: "button-primary" },
  check_out: { label: "Check out", icon: LogOut, variant: "button-primary" },
  no_show: { label: "Mark no-show", icon: UserX, variant: "button-secondary" },
  cancel: { label: "Cancel booking", icon: Ban, variant: "button-danger" },
};

export function ReservationStatusActions({ id, status, today, checkIn, checkOut }: { id: string; status: ReservationStatusValue; today: string; checkIn: string; checkOut: string }) {
  const { pending, message, run } = useAction();
  const [cancelling, setCancelling] = useState(false);
  const actions = allowedReservationActions(status).filter((action) => (action === "check_in" || action === "no_show" ? today >= checkIn : true));
  if (!actions.length) return null;
  const go = async (action: ReservationAction, reason?: string) => {
    if (action === "check_out" && today < checkOut && !(await askConfirm({ title: "Check out early?", message: "Remaining nights will be released back to availability.", confirmLabel: "Check out now" }))) return;
    if (action === "no_show" && !(await askConfirm({ title: "Record a no-show?", message: "The unit will be released.", confirmLabel: "Record no-show", danger: true }))) return;
    run(() => changeReservationStatus({ id, action, reason }), () => setCancelling(false));
  };
  return <div className="inline-form">
    <div className="action-bar">{actions.map((action) => { const meta = actionMeta[action]; const Icon = meta.icon; return <button key={action} type="button" className={`button ${meta.variant}`} disabled={pending} onClick={() => (action === "cancel" ? setCancelling(true) : go(action))}><Icon size={16} />{meta.label}</button>; })}</div>
    {cancelling ? <form className="inline-form" onSubmit={(event) => { event.preventDefault(); const reason = String(new FormData(event.currentTarget).get("reason") || ""); go("cancel", reason); }}><div className="field"><label htmlFor="cancel-reason">Cancellation reason</label><input id="cancel-reason" name="reason" required minLength={2} maxLength={240} placeholder="Guest changed plans" /></div><div className="inline-actions"><button type="button" className="button button-secondary button-sm" onClick={() => setCancelling(false)}>Keep booking</button><button className="button button-danger button-sm" disabled={pending}>Confirm cancellation</button></div></form> : null}
    <Toast message={message} />
  </div>;
}

type Payment = { id: string; kind: string; status: string; method: string; amountMinor: number; currency: string; paidOn: string; reference: string | null; notes: string | null; voidReason: string | null; recordedBy: string | null };

export function PaymentPanel({ reservationId, currency, totalMinor, paidMinor, balanceMinor, payments, today, canWrite, canVoid }: { reservationId: string; currency: string; totalMinor: number; paidMinor: number; balanceMinor: number; payments: Payment[]; today: string; canWrite: boolean; canVoid: boolean }) {
  const { pending, message, run } = useAction();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"payment" | "refund">("payment");
  return <section className="card panel">
    <div className="panel-head"><div><h2>Payments</h2><p>Every amount received for this booking. Mistakes are voided, never deleted.</p></div>{canWrite && !open ? <button type="button" className={`button button-sm ${balanceMinor > 0 ? "button-primary" : "button-secondary"}`} onClick={() => { setKind("payment"); setOpen(true); }}><Plus size={14} />Add payment</button> : null}</div>
    <div className="money-summary"><div><span>Booking amount</span><strong>{formatMoney(totalMinor, currency)}</strong></div><div><span>Received</span><strong className="positive-text">{formatMoney(paidMinor, currency)}</strong></div><div><span>{balanceMinor < 0 ? "Credit due to guest" : "Remaining"}</span><strong className={balanceMinor > 0 ? "danger-text" : undefined}>{formatMoney(Math.abs(balanceMinor), currency)}</strong></div></div>
    {open ? <form className="inline-form spaced" onSubmit={(event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); run(() => recordPayment({ ...data, reservationId }), () => setOpen(false)); }}>
      <div className="form-grid">
        <div className="field"><label htmlFor="kind">Type</label><select id="kind" name="kind" value={kind} onChange={(event) => setKind(event.target.value as "payment" | "refund")}><option value="payment">Payment received</option><option value="refund">Refund issued</option></select></div>
        <div className="field"><label htmlFor="amount">Amount ({currency})</label><input id="amount" name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" required max={kind === "payment" && balanceMinor > 0 ? (balanceMinor / 100).toFixed(2) : kind === "refund" ? (paidMinor / 100).toFixed(2) : undefined} defaultValue={kind === "payment" && balanceMinor > 0 ? (balanceMinor / 100).toFixed(2) : ""} key={kind} /></div>
        <div className="field"><label htmlFor="method">Method</label><select id="method" name="method" defaultValue="upi">{Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="field"><label htmlFor="paidOn">Date</label><input id="paidOn" name="paidOn" type="date" required defaultValue={today} max={today} /></div>
        <div className="field"><label htmlFor="reference">Reference (optional)</label><input id="reference" name="reference" maxLength={120} placeholder="UTR / transaction id" /></div>
        <div className="field"><label htmlFor="notes">Notes (optional)</label><input id="notes" name="notes" maxLength={2000} /></div>
      </div>
      <div className="inline-actions"><button type="button" className="button button-secondary button-sm" onClick={() => setOpen(false)}>Cancel</button><button className="button button-primary button-sm" disabled={pending}>{pending ? "Saving…" : kind === "refund" ? "Record refund" : "Record payment"}</button></div>
    </form> : null}
    {payments.length ? <div className="list-rows">{payments.map((payment) => <div key={payment.id} className={`list-row ${payment.status === "void" ? "voided" : ""}`}><div><strong>{payment.kind === "refund" ? "−" : ""}{formatMoney(payment.amountMinor, payment.currency)} · {paymentMethods[payment.method] ?? payment.method}</strong><small>{formatDate(payment.paidOn)}{payment.reference ? ` · Ref ${payment.reference}` : ""}{payment.recordedBy ? ` · by ${payment.recordedBy}` : ""}{payment.status === "void" && payment.voidReason ? ` · Voided: ${payment.voidReason}` : ""}</small></div><div className="row-actions"><StatusBadge status={payment.status === "void" ? "void" : payment.kind} />{canVoid && payment.status !== "void" ? <button type="button" className="button button-ghost button-sm" disabled={pending} onClick={async () => { const reason = await askText({ title: "Void this entry?", message: "The entry stays in the history, marked as void.", label: "Reason", required: true, placeholder: "e.g. Recorded twice", confirmLabel: "Void entry" }); if (reason) run(() => voidPayment({ id: payment.id, reason }, reservationId)); }}>Void</button> : null}</div></div>)}</div> : <p className="muted" style={{ margin: 0 }}>No payments recorded yet.</p>}
    <Toast message={message} />
  </section>;
}
