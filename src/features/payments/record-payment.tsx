"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { recordPayment } from "@/features/reservations/actions";
import { Toast, useAction } from "@/features/shared/use-action";
import { formatMoney } from "@/lib/operations/money";
import { paymentMethods } from "@/lib/validations/operations";

export type PayableBooking = { id: string; guest: string; label: string; balanceMinor: number; currency: string };

/** "Record payment" for one booking, without leaving the page. The amount starts at the full balance. */
export function RecordPaymentButton({ booking, today, compact = false }: { booking: PayableBooking; today: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const { pending, message, run } = useAction();
  return <>
    <button type="button" className={`button ${compact ? "button-secondary button-sm" : "button-primary"}`} onClick={() => setOpen(true)}><Plus size={14} />Record payment</button>
    {open ? <Modal title={`Payment from ${booking.guest}`} description={`${booking.label} · ${formatMoney(booking.balanceMinor, booking.currency)} still owed`} onClose={() => setOpen(false)}>
      <form onSubmit={(event) => { event.preventDefault(); if (pending) return; const data = Object.fromEntries(new FormData(event.currentTarget)); run(() => recordPayment({ ...data, kind: "payment", reservationId: booking.id }), () => setOpen(false)); }}>
        <div className="form-grid">
          <div className="field"><label htmlFor={`amount-${booking.id}`}>Amount ({booking.currency})</label><input id={`amount-${booking.id}`} name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" max={(booking.balanceMinor / 100).toFixed(2)} required defaultValue={(booking.balanceMinor / 100).toFixed(2)} /></div>
          <div className="field"><label htmlFor={`method-${booking.id}`}>Paid by</label><select id={`method-${booking.id}`} name="method" defaultValue="upi">{Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          <div className="field"><label htmlFor={`date-${booking.id}`}>Date</label><input id={`date-${booking.id}`} name="paidOn" type="date" required defaultValue={today} max={today} /></div>
          <div className="field"><label htmlFor={`ref-${booking.id}`}>Reference (optional)</label><input id={`ref-${booking.id}`} name="reference" maxLength={120} placeholder="UPI / transaction id" /></div>
          <div className="field full"><label htmlFor={`notes-${booking.id}`}>Notes (optional)</label><input id={`notes-${booking.id}`} name="notes" maxLength={2000} /></div>
        </div>
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setOpen(false)}>Cancel</button><button className="button button-primary" disabled={pending}>{pending ? "Saving…" : "Save payment"}</button></div>
      </form>
    </Modal> : null}
    <Toast message={message} />
  </>;
}
