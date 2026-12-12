"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CheckCircle2, Clock, Moon, Search, TriangleAlert, UserPlus, X } from "lucide-react";
import { formatTime, visitLength } from "@/lib/operations/stays";
import { reservationSources } from "@/lib/operations/reservations";
import { paymentMethods } from "@/lib/validations/operations";
import { checkAvailability, createReservation, findGuests, updateReservation } from "./actions";

type Unit = { id: string; name: string; code: string; maxOccupancy: number };
type PropertyOption = { id: string; name: string; currency: string; units: Unit[] };
type GuestOption = { id: string; fullName: string; email: string | null; phone: string | null; isVip: boolean };
type Conflicts = {
  reservations: { reference: string; checkIn: string; checkOut: string; stayType?: string; arrivalTime?: string | null; departureTime?: string | null; guest?: string }[];
  blocks: { reason: string; startsOn: string; endsOn: string }[];
  imported: { summary: string | null; startsOn: string; endsOn: string }[];
};

export type ReservationFormValues = {
  propertyId: string; unitId: string; checkIn: string; checkOut: string; stayType?: string; arrivalTime?: string; departureTime?: string; adults: number; children: number;
  status: string; source: string; externalReference: string; totalAmount: string; paymentDueOn: string;
  specialRequests: string; internalNotes: string; guest: GuestOption | null; guestName?: string; guestEmail?: string; guestPhone?: string;
};

const nights = (from: string, to: string) => (from && to && to > from ? Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) : 0);
const shortDate = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));

export function ReservationForm({ properties, initial, reservationId, enquiryId, lockedStatus }: { properties: PropertyOption[]; initial: ReservationFormValues; reservationId?: string; enquiryId?: string; lockedStatus?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [propertyId, setPropertyId] = useState(initial.propertyId || (properties.length === 1 ? properties[0].id : ""));
  // One apartment: a single property with a single unit is chosen automatically and its pickers are hidden.
  const singleUnit = properties.length === 1 && properties[0].units.length === 1 ? properties[0].units[0] : null;
  const [unitId, setUnitId] = useState(initial.unitId || singleUnit?.id || "");
  const [checkIn, setCheckIn] = useState(initial.checkIn);
  const [checkOutDate, setCheckOut] = useState(initial.checkOut);
  const [stayType, setStayType] = useState(initial.stayType === "day_use" ? "day_use" : "overnight");
  const [arrivalTime, setArrivalTime] = useState(initial.arrivalTime ?? "");
  const [departureTime, setDepartureTime] = useState(initial.departureTime ?? "");
  const dayUse = stayType === "day_use";
  // A day-use stay ends on the day it starts and occupies no night.
  const checkOut = dayUse ? checkIn : checkOutDate;
  const [total, setTotal] = useState(initial.totalAmount);
  const [paidNow, setPaidNow] = useState("");
  const [guest, setGuest] = useState<GuestOption | null>(initial.guest);
  const [newGuest, setNewGuest] = useState(!initial.guest && Boolean(initial.guestName));
  const [newGuestName, setNewGuestName] = useState(initial.guestName ?? "");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GuestOption[]>([]);
  const [searched, setSearched] = useState("");
  const [availability, setAvailability] = useState<{ key: string; conflicts: Conflicts | null } | null>(null);
  const property = properties.find((item) => item.id === propertyId);
  const currency = property?.currency ?? "INR";
  const stayNights = nights(checkIn, checkOut);
  const perNight = !dayUse && stayNights && Number(total) ? Number(total) / stayNights : 0;
  const balance = Math.max((Number(total) || 0) - (Number(paidNow) || 0), 0);
  const searchTimer = useRef<number | undefined>(undefined);

  // Availability is keyed by the stay it was checked for, so stale answers are never shown.
  const timesValid = !dayUse || !arrivalTime || !departureTime || departureTime > arrivalTime;
  const stayKey = propertyId && unitId && checkIn && checkOut && (dayUse || checkOut > checkIn) && timesValid ? `${propertyId}|${unitId}|${stayType}|${checkIn}|${checkOut}|${arrivalTime}|${departureTime}` : null;
  const conflicts = availability && availability.key === stayKey ? availability.conflicts : null;
  const checking = Boolean(stayKey) && availability?.key !== stayKey;
  useEffect(() => {
    if (!stayKey) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const result = await checkAvailability({ propertyId, unitId, stayType, checkIn, checkOut, arrivalTime, departureTime, excludeReservationId: reservationId });
      if (!cancelled) setAvailability({ key: stayKey, conflicts: result.ok ? result.conflicts : null });
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [stayKey, propertyId, unitId, stayType, checkIn, checkOut, arrivalTime, departureTime, reservationId]);

  const onQuery = (value: string) => {
    setQuery(value);
    window.clearTimeout(searchTimer.current);
    if (value.trim().length < 2) { setResults([]); setSearched(""); return; }
    searchTimer.current = window.setTimeout(async () => { setResults(await findGuests(value)); setSearched(value); }, 250);
  };
  const startNewGuest = () => {
    // A typed phone number goes to the phone field, anything else becomes the name.
    const typed = query.trim();
    setNewGuestName(/^[+\d\s()-]{6,}$/.test(typed) ? "" : typed);
    setNewGuest(true);
    setGuest(null);
  };

  const blocking = useMemo(() => Boolean(conflicts && (conflicts.reservations.length || conflicts.blocks.length)), [conflicts]);
  const guestChosen = newGuest || Boolean(guest);

  const submit = (form: HTMLFormElement) => {
    setError("");
    if (!guestChosen) { setError("Choose the guest first: search for them, or add them as a new guest."); return; }
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    const payload = { ...data, guestId: !newGuest && guest ? guest.id : "", enquiryId: enquiryId ?? "", ...(lockedStatus ? { status: lockedStatus === "tentative" ? "tentative" : "confirmed" } : {}) };
    start(async () => {
      const result = reservationId ? await updateReservation(reservationId, payload) : await createReservation(payload);
      if (!result.ok) { setError(result.error || "The booking could not be saved."); return; }
      router.push(`/reservations/${reservationId ?? result.id}`);
      router.refresh();
    });
  };

  const conflictLine = (row: Conflicts["reservations"][number]) => row.stayType === "day_use"
    ? `${row.guest ?? row.reference} · day-use ${shortDate(row.checkIn)}${row.arrivalTime && row.departureTime ? `, ${formatTime(row.arrivalTime)} – ${formatTime(row.departureTime)}` : ""}`
    : `${row.guest ?? row.reference} · ${shortDate(row.checkIn)} → ${shortDate(row.checkOut)}`;

  return <form className="form-shell card booking-form" onSubmit={(event) => { event.preventDefault(); submit(event.currentTarget); }}>
    <section className="form-section">
      <h2><span className="step">1</span>Guest</h2>
      {guest && !newGuest ? <div className="selected-guest"><div><strong>{guest.fullName}</strong>{guest.isVip ? <span className="status-badge status-warning" style={{ marginLeft: 8 }}>VIP</span> : null}<div className="muted" style={{ fontSize: 12 }}>{[guest.phone, guest.email].filter(Boolean).join(" · ") || "No contact details"}</div></div><button type="button" className="button button-ghost button-sm" onClick={() => { setGuest(null); setQuery(""); setResults([]); }}><X size={14} />Change</button></div>
        : !newGuest ? <div className="guest-picker">
          <label className="search-field"><Search size={16} /><input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Type a name or phone number" aria-label="Search guests" autoFocus={!reservationId} /></label>
          {results.length ? <div className="guest-results">{results.map((row) => <button type="button" key={row.id} onClick={() => { setGuest(row); setResults([]); }}><strong>{row.fullName}</strong><span className="muted">{row.phone || row.email || ""}</span></button>)}</div> : searched && searched === query ? <small className="muted">No guest found for “{searched}”.</small> : null}
          <button type="button" className="button button-secondary button-sm" style={{ justifySelf: "start" }} onClick={startNewGuest}><UserPlus size={14} />{query.trim() && !results.length ? `Add “${query.trim()}” as a new guest` : "New guest"}</button>
        </div>
          : <div className="form-grid">
            <div className="field"><label htmlFor="guestName">Full name</label><input id="guestName" name="guestName" required maxLength={160} defaultValue={newGuestName} autoFocus /></div>
            <div className="field"><label htmlFor="guestPhone">Phone</label><input id="guestPhone" name="guestPhone" type="tel" maxLength={40} defaultValue={initial.guestPhone ?? (/^[+\d\s()-]{6,}$/.test(query.trim()) ? query.trim() : "")} /></div>
            <div className="field"><label htmlFor="guestEmail">Email (optional)</label><input id="guestEmail" name="guestEmail" type="email" maxLength={254} defaultValue={initial.guestEmail} /></div>
            <div className="field" style={{ justifyContent: "flex-end" }}><button type="button" className="button button-ghost" onClick={() => setNewGuest(false)}><Search size={14} />Search existing guests</button></div>
          </div>}
    </section>

    <section className="form-section">
      <h2><span className="step">2</span>Stay</h2>
      <div className="form-grid">
        {singleUnit ? <><input type="hidden" name="propertyId" value={propertyId} /><input type="hidden" name="unitId" value={unitId} /></> : <>
          <div className="field"><label htmlFor="propertyId">Property</label><select id="propertyId" name="propertyId" required value={propertyId} disabled={Boolean(reservationId)} onChange={(event) => { setPropertyId(event.target.value); setUnitId(""); }}><option value="" disabled>Select property</option>{properties.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{reservationId ? <input type="hidden" name="propertyId" value={propertyId} /> : null}</div>
          <div className="field"><label htmlFor="unitId">Unit</label><select id="unitId" name="unitId" required value={unitId} onChange={(event) => setUnitId(event.target.value)}><option value="" disabled>{property ? "Select unit" : "Choose a property first"}</option>{property?.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} · {unit.code} (sleeps {unit.maxOccupancy})</option>)}</select>{property && !property.units.length ? <small className="field-error">This property has no active units. Add one under Settings first.</small> : null}</div>
        </>}
        <div className="field full">
          <span>Type of stay</span>
          <div className="choice-cards" role="radiogroup" aria-label="Type of stay">
            <button type="button" role="radio" aria-checked={!dayUse} className={!dayUse ? "active" : ""} disabled={lockedStatus === "checked_in"} onClick={() => setStayType("overnight")}><Moon size={18} /><strong>Overnight</strong><small>Stays one or more nights</small></button>
            <button type="button" role="radio" aria-checked={dayUse} className={dayUse ? "active" : ""} disabled={lockedStatus === "checked_in"} onClick={() => setStayType("day_use")}><Clock size={18} /><strong>Day-use</strong><small>A few hours, leaves the same day</small></button>
          </div>
          <input type="hidden" name="stayType" value={stayType} />
        </div>
        <div className="field"><label htmlFor="checkIn">{dayUse ? "Date" : "Check-in date"}</label><input id="checkIn" name="checkIn" type="date" required value={checkIn} disabled={lockedStatus === "checked_in"} onChange={(event) => { setCheckIn(event.target.value); if (!dayUse && checkOutDate && checkOutDate <= event.target.value) setCheckOut(""); }} />{lockedStatus === "checked_in" ? <input type="hidden" name="checkIn" value={checkIn} /> : null}</div>
        {dayUse ? <input type="hidden" name="checkOut" value={checkIn} /> : <div className="field"><label htmlFor="checkOut">Check-out date</label><input id="checkOut" name="checkOut" type="date" required min={checkIn || undefined} value={checkOutDate} onChange={(event) => setCheckOut(event.target.value)} /><small className="muted">{stayNights ? `${stayNights} night${stayNights === 1 ? "" : "s"}` : "The day the guest leaves"}</small></div>}
        <div className="field"><label htmlFor="arrivalTime">Arrival time{dayUse ? "" : " (optional)"}</label><input id="arrivalTime" name="arrivalTime" type="time" required={dayUse} value={arrivalTime} onChange={(event) => setArrivalTime(event.target.value)} /></div>
        <div className="field"><label htmlFor="departureTime">Departure time{dayUse ? "" : " (optional)"}</label><input id="departureTime" name="departureTime" type="time" required={dayUse} min={dayUse ? arrivalTime || undefined : undefined} value={departureTime} onChange={(event) => setDepartureTime(event.target.value)} />{!timesValid ? <small className="field-error">Departure must be after arrival.</small> : dayUse && visitLength(arrivalTime, departureTime) ? <small className="muted">{visitLength(arrivalTime, departureTime)}</small> : null}</div>
        <div className="field"><label htmlFor="adults">Adults</label><input id="adults" name="adults" type="number" min={1} max={50} required defaultValue={initial.adults} /></div>
        <div className="field"><label htmlFor="children">Children</label><input id="children" name="children" type="number" min={0} max={50} defaultValue={initial.children} /></div>
        <div className="field full" aria-live="polite">
          {checking ? <div className="conflict-box muted">Checking availability…</div> : conflicts ? (blocking || conflicts.imported.length
            ? <div className="conflict-box"><strong><TriangleAlert size={15} />{blocking ? "Not available" : "Already closed on a portal calendar"}</strong><ul>{conflicts.reservations.map((row) => <li key={row.reference}>{conflictLine(row)}</li>)}{conflicts.blocks.map((row) => <li key={row.startsOn + row.reason}>Blocked: {row.reason} · {shortDate(row.startsOn)} → {shortDate(row.endsOn)}</li>)}{conflicts.imported.map((row) => <li key={row.startsOn + (row.summary ?? "")}>Portal: {row.summary || "Closed"} · {shortDate(row.startsOn)} → {shortDate(row.endsOn)}</li>)}</ul>{!blocking ? <label className="checkbox-row" style={{ marginTop: 10 }}><input type="checkbox" name="allowImportedOverlap" /><span>This is that portal booking (record its guest and payment here)</span></label> : null}</div>
            : <div className="conflict-box ok"><CheckCircle2 size={15} />Available{dayUse ? " for these hours" : " for these dates"}.</div>) : null}
        </div>
      </div>
    </section>

    <section className="form-section">
      <h2><span className="step">3</span>Amount</h2>
      <div className="form-grid">
        <div className="field"><label htmlFor="totalAmount">{dayUse ? "Price for the visit" : "Total for the stay"} ({currency})</label><input id="totalAmount" name="totalAmount" type="number" inputMode="decimal" min={0} step="0.01" required value={total} onChange={(event) => setTotal(event.target.value)} /><small className="muted">{perNight ? `≈ ${perNight.toFixed(0)} per night` : "Including any extras"}</small></div>
        {reservationId ? null : <>
          <div className="field"><label htmlFor="paidNow">Received now (optional)</label><input id="paidNow" name="paidNow" type="number" inputMode="decimal" min={0} step="0.01" max={total || undefined} value={paidNow} onChange={(event) => setPaidNow(event.target.value)} placeholder="0" /><small className="muted">{Number(total) ? (balance ? `Balance after this: ${balance.toLocaleString("en-IN")}` : "Fully paid") : "Advance or full payment"}</small></div>
          {Number(paidNow) > 0 ? <div className="field"><label htmlFor="paidMethod">Paid by</label><select id="paidMethod" name="paidMethod" defaultValue="upi">{Object.entries(paymentMethods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div> : null}
        </>}
      </div>
      {reservationId ? <p className="muted section-note">Record payments from the booking page.</p> : null}
    </section>

    <details className="form-section more-details" open={Boolean(initial.internalNotes || initial.specialRequests || initial.externalReference || initial.paymentDueOn || (initial.source && initial.source !== "direct"))}>
      <summary>More details <small>Source, status, notes</small></summary>
      <div className="form-grid">
        <div className="field"><label htmlFor="source">Booked through</label><select id="source" name="source" defaultValue={initial.source || "direct"}>{Object.entries(reservationSources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        {lockedStatus ? null : <div className="field"><label htmlFor="status">Status</label><select id="status" name="status" defaultValue={initial.status || "confirmed"}><option value="confirmed">Confirmed</option><option value="tentative">On hold (not confirmed yet)</option></select></div>}
        <div className="field"><label htmlFor="externalReference">Portal booking code</label><input id="externalReference" name="externalReference" maxLength={120} defaultValue={initial.externalReference} placeholder="e.g. 4512 889 201" /></div>
        <div className="field"><label htmlFor="paymentDueOn">Balance due by</label><input id="paymentDueOn" name="paymentDueOn" type="date" defaultValue={initial.paymentDueOn} /></div>
        <div className="field full"><label htmlFor="specialRequests">Guest requests</label><textarea id="specialRequests" name="specialRequests" maxLength={4000} defaultValue={initial.specialRequests} placeholder="e.g. Birthday decoration, early check-in" /></div>
        <div className="field full"><label htmlFor="internalNotes">Private notes</label><textarea id="internalNotes" name="internalNotes" maxLength={4000} defaultValue={initial.internalNotes} placeholder="Only you see these" /></div>
      </div>
    </details>

    {error ? <p className="form-feedback danger-text" role="alert">{error}</p> : null}
    <div className="form-actions"><Link className="button button-secondary" href={reservationId ? `/reservations/${reservationId}` : "/reservations"}>Cancel</Link><button className="button button-primary" disabled={pending || blocking || !timesValid}>{pending ? "Saving…" : reservationId ? "Save changes" : "Save booking"}</button></div>
  </form>;
}
