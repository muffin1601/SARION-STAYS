"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Search, UserPlus, X } from "lucide-react";
import { reservationSources } from "@/lib/operations/reservations";
import { checkAvailability, createReservation, findGuests, updateReservation } from "./actions";

type Unit = { id: string; name: string; code: string; maxOccupancy: number };
type PropertyOption = { id: string; name: string; currency: string; units: Unit[] };
type GuestOption = { id: string; fullName: string; email: string | null; phone: string | null; isVip: boolean };
type Conflicts = { reservations: { reference: string; checkIn: string; checkOut: string }[]; blocks: { reason: string; startsOn: string; endsOn: string }[]; imported: { summary: string | null; startsOn: string; endsOn: string }[] };

export type ReservationFormValues = {
  propertyId: string; unitId: string; checkIn: string; checkOut: string; adults: number; children: number;
  status: string; source: string; externalReference: string; totalAmount: string; paymentDueOn: string;
  specialRequests: string; internalNotes: string; guest: GuestOption | null; guestName?: string; guestEmail?: string; guestPhone?: string;
};

const nights = (from: string, to: string) => (from && to && to > from ? Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) : 0);

export function ReservationForm({ properties, initial, reservationId, enquiryId, lockedStatus }: { properties: PropertyOption[]; initial: ReservationFormValues; reservationId?: string; enquiryId?: string; lockedStatus?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [propertyId, setPropertyId] = useState(initial.propertyId || (properties.length === 1 ? properties[0].id : ""));
  // One apartment: a single property with a single unit is chosen automatically and its pickers are hidden.
  const singleUnit = properties.length === 1 && properties[0].units.length === 1 ? properties[0].units[0] : null;
  const [unitId, setUnitId] = useState(initial.unitId || singleUnit?.id || "");
  const [checkIn, setCheckIn] = useState(initial.checkIn);
  const [checkOut, setCheckOut] = useState(initial.checkOut);
  const [total, setTotal] = useState(initial.totalAmount);
  const [guest, setGuest] = useState<GuestOption | null>(initial.guest);
  const [newGuest, setNewGuest] = useState(!initial.guest);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GuestOption[]>([]);
  const [availability, setAvailability] = useState<{ key: string; conflicts: Conflicts | null } | null>(null);
  const property = properties.find((item) => item.id === propertyId);
  const stayNights = nights(checkIn, checkOut);
  const perNight = stayNights && Number(total) ? Number(total) / stayNights : 0;
  const searchTimer = useRef<number | undefined>(undefined);

  // Availability is keyed by the stay it was checked for, so stale answers are never shown.
  const stayKey = propertyId && unitId && checkIn && checkOut && checkOut > checkIn ? `${propertyId}|${unitId}|${checkIn}|${checkOut}` : null;
  const conflicts = availability && availability.key === stayKey ? availability.conflicts : null;
  const checking = Boolean(stayKey) && availability?.key !== stayKey;
  useEffect(() => {
    if (!stayKey) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const result = await checkAvailability({ propertyId, unitId, checkIn, checkOut, excludeReservationId: reservationId });
      if (!cancelled) setAvailability({ key: stayKey, conflicts: result.ok ? result.conflicts : null });
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [stayKey, propertyId, unitId, checkIn, checkOut, reservationId]);

  const onQuery = (value: string) => {
    setQuery(value);
    window.clearTimeout(searchTimer.current);
    if (value.trim().length < 2) { setResults([]); return; }
    searchTimer.current = window.setTimeout(async () => setResults(await findGuests(value)), 250);
  };

  const blocking = useMemo(() => Boolean(conflicts && (conflicts.reservations.length || conflicts.blocks.length)), [conflicts]);

  const submit = (form: HTMLFormElement) => {
    setError("");
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const payload = { ...data, guestId: !newGuest && guest ? guest.id : "", enquiryId: enquiryId ?? "", ...(lockedStatus ? { status: lockedStatus === "tentative" ? "tentative" : "confirmed" } : {}) };
    start(async () => {
      const result = reservationId ? await updateReservation(reservationId, payload) : await createReservation(payload);
      if (!result.ok) { setError(result.error || "The reservation could not be saved."); return; }
      router.push(`/reservations/${reservationId ?? result.id}`);
      router.refresh();
    });
  };

  return <form className="form-shell card" onSubmit={(event) => { event.preventDefault(); submit(event.currentTarget); }}>
    <section className="form-section">
      <h2>Stay</h2><p>A guest leaving on the 12th frees the apartment for a new arrival on the 12th.</p>
      <div className="form-grid">
        {singleUnit ? <><input type="hidden" name="propertyId" value={propertyId} /><input type="hidden" name="unitId" value={unitId} /></> : <>
        <div className="field"><label htmlFor="propertyId">Property</label><select id="propertyId" name="propertyId" required value={propertyId} disabled={Boolean(reservationId)} onChange={(event) => { setPropertyId(event.target.value); setUnitId(""); }}><option value="" disabled>Select property</option>{properties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{reservationId ? <input type="hidden" name="propertyId" value={propertyId} /> : null}</div>
        <div className="field"><label htmlFor="unitId">Unit</label><select id="unitId" name="unitId" required value={unitId} onChange={(event) => setUnitId(event.target.value)}><option value="" disabled>{property ? "Select unit" : "Choose a property first"}</option>{property?.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.code} (sleeps {unit.maxOccupancy})</option>)}</select>{property && !property.units.length ? <small className="field-error">This property has no active units. Add one under Properties first.</small> : null}</div>
        </>}
        <div className="field"><label htmlFor="checkIn">Check-in</label><input id="checkIn" name="checkIn" type="date" required value={checkIn} disabled={lockedStatus === "checked_in"} onChange={(event) => setCheckIn(event.target.value)} />{lockedStatus === "checked_in" ? <input type="hidden" name="checkIn" value={checkIn} /> : null}</div>
        <div className="field"><label htmlFor="checkOut">Check-out</label><input id="checkOut" name="checkOut" type="date" required min={checkIn || undefined} value={checkOut} onChange={(event) => setCheckOut(event.target.value)} /><small className="muted">{stayNights ? `${stayNights} night${stayNights === 1 ? "" : "s"}` : "Choose dates"}</small></div>
        <div className="field"><label htmlFor="adults">Adults</label><input id="adults" name="adults" type="number" min={1} max={50} required defaultValue={initial.adults} /></div>
        <div className="field"><label htmlFor="children">Children</label><input id="children" name="children" type="number" min={0} max={50} defaultValue={initial.children} /></div>
        <div className="field full" aria-live="polite">
          {checking ? <small className="muted">Checking availability…</small> : conflicts ? (blocking || conflicts.imported.length ? <div className="conflict-box"><strong>{blocking ? "Not available" : "These dates are already closed on a portal calendar"}</strong><ul>{conflicts.reservations.map((row) => <li key={row.reference}>Reservation {row.reference}: {row.checkIn} → {row.checkOut}</li>)}{conflicts.blocks.map((row) => <li key={row.startsOn + row.reason}>Blocked ({row.reason}): {row.startsOn} → {row.endsOn}</li>)}{conflicts.imported.map((row) => <li key={row.startsOn + (row.summary ?? "")}>Imported: {row.summary || "Unavailable"} {row.startsOn} → {row.endsOn}</li>)}</ul>{!blocking ? <label className="checkbox-row" style={{ marginTop: 10 }}><input type="checkbox" name="allowImportedOverlap" /><span>This is that portal booking (record its guest and payment here)</span></label> : null}</div> : <div className="conflict-box ok">Available for these dates.</div>) : null}
        </div>
      </div>
    </section>

    <section className="form-section">
      <h2>Guest</h2><p>Search existing guests by name, phone or email, or add a new guest.</p>
      {!newGuest && guest ? <div className="selected-guest"><div><strong>{guest.fullName}</strong>{guest.isVip ? <span className="status-badge status-warning" style={{ marginLeft: 8 }}>VIP</span> : null}<div className="muted" style={{ fontSize: 12 }}>{[guest.phone, guest.email].filter(Boolean).join(" · ") || "No contact details"}</div></div><button type="button" className="button button-ghost button-sm" onClick={() => { setGuest(null); setQuery(""); }}><X size={14} />Change</button></div>
        : !newGuest ? <div className="guest-picker"><label className="search-field"><Search size={16} /><input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search guests…" aria-label="Search guests" /></label>{results.length ? <div className="guest-results">{results.map((row) => <button type="button" key={row.id} onClick={() => { setGuest(row); setResults([]); }}><strong>{row.fullName}</strong><span className="muted">{row.phone || row.email || ""}</span></button>)}</div> : query.length >= 2 ? <small className="muted">No matching guests.</small> : null}<button type="button" className="button button-secondary button-sm" style={{ justifySelf: "start" }} onClick={() => setNewGuest(true)}><UserPlus size={14} />New guest instead</button></div>
          : <div className="form-grid"><div className="field"><label htmlFor="guestName">Full name</label><input id="guestName" name="guestName" required maxLength={160} defaultValue={initial.guestName} /></div><div className="field"><label htmlFor="guestPhone">Phone</label><input id="guestPhone" name="guestPhone" type="tel" maxLength={40} defaultValue={initial.guestPhone} /></div><div className="field"><label htmlFor="guestEmail">Email</label><input id="guestEmail" name="guestEmail" type="email" maxLength={254} defaultValue={initial.guestEmail} /></div><div className="field" style={{ justifyContent: "flex-end" }}><button type="button" className="button button-ghost" onClick={() => setNewGuest(false)}><Search size={14} />Pick an existing guest</button></div></div>}
    </section>

    <section className="form-section">
      <h2>Booking details</h2><p>Amounts are in {property?.currency ?? "INR"}.</p>
      <div className="form-grid">
        {lockedStatus ? null : <div className="field"><label htmlFor="status">Status</label><select id="status" name="status" defaultValue={initial.status || "confirmed"}><option value="confirmed">Confirmed</option><option value="tentative">Tentative (hold)</option></select></div>}
        <div className="field"><label htmlFor="source">Source</label><select id="source" name="source" defaultValue={initial.source || "direct"}>{Object.entries(reservationSources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="field"><label htmlFor="externalReference">Portal booking code (optional)</label><input id="externalReference" name="externalReference" maxLength={120} defaultValue={initial.externalReference} placeholder="e.g. HMABC123" /></div>
        <div className="field"><label htmlFor="totalAmount">Total amount</label><input id="totalAmount" name="totalAmount" type="number" min={0} step="0.01" required value={total} onChange={(event) => setTotal(event.target.value)} /><small className="muted">{perNight ? `≈ ${perNight.toFixed(2)} per night` : "Total for the whole stay"}</small></div>
        <div className="field"><label htmlFor="paymentDueOn">Balance due by (optional)</label><input id="paymentDueOn" name="paymentDueOn" type="date" defaultValue={initial.paymentDueOn} /><small className="muted">Shown as overdue under Earnings if still unpaid by then.</small></div>
        <div className="field full"><label htmlFor="specialRequests">Guest requests</label><textarea id="specialRequests" name="specialRequests" maxLength={4000} defaultValue={initial.specialRequests} /></div>
        <div className="field full"><label htmlFor="internalNotes">Private notes</label><textarea id="internalNotes" name="internalNotes" maxLength={4000} defaultValue={initial.internalNotes} /></div>
      </div>
    </section>
    {error ? <p className="form-feedback danger-text" role="alert">{error}</p> : null}
    <div className="form-actions"><Link className="button button-secondary" href={reservationId ? `/reservations/${reservationId}` : "/reservations"}>Cancel</Link><button className="button button-primary" disabled={pending || blocking}>{pending ? "Saving…" : reservationId ? "Save changes" : "Save booking"}</button></div>
  </form>;
}
