"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight, CircleAlert, Clock, Copy, Link2, Lock, LogOut, Moon, Plus, Power, RotateCw, Trash2 } from "lucide-react";
import { askConfirm, showCopyValue } from "@/components/ui/dialogs";
import { Modal } from "@/components/ui/modal";
import { formatTime } from "@/lib/operations/stays";
import { createAvailabilityBlock, createIcalFeed, reopenAvailabilityBlock, retireIcalFeed, rotateIcalExportToken, setIcalFeedEnabled, syncIcalFeed, updateAvailabilityBlock } from "./actions";

type Property = { id: string; name: string; units: { id: string; name: string; code: string }[] };
type Booking = { id: string; guest: string; status: string; arrivalTime: string | null; departureTime: string | null };
type Event = { id: string; propertyId: string; unitId: string | null; icalFeedId?: string | null; source: string; status: string; summary: string | null; startsOn: string; endsOn: string; booking?: Booking | null };
type Block = { id: string; propertyId: string; unitId: string | null; category: string; reason: string; notes?: string | null; startsOn: string; endsOn: string };
type DayUse = { id: string; propertyId: string; unitId: string; reference: string; guest?: string; status?: string; date: string; arrivalTime: string | null; departureTime: string | null };
type Feed = { id: string; propertyId: string; unitId: string | null; providerName: string; enabled: boolean; syncStatus: string; lastAttemptedAt: string | null; lastSuccessfulAt: string | null; lastError: string | null; nextEligibleSyncAt: string | null; exportTokenCreatedAt: string | null };

const DAY = 86_400_000;
const iso = (date: Date) => date.toISOString().slice(0, 10);
const addDay = (value: string, amount: number) => iso(new Date(Date.parse(`${value}T00:00:00Z`) + amount * DAY));
const plusMonths = (value: string, amount: number) => { const date = new Date(`${value}T00:00:00Z`); date.setUTCMonth(date.getUTCMonth() + amount); return iso(date); };
const fmt = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
const longDay = (value: string) => fmt(value, { weekday: "long", day: "numeric", month: "long" });
const shortDay = (value: string) => fmt(value, { day: "numeric", month: "short" });
const nightsBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const stamp = (value: string | null) => (value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "Not yet");
const categories: Record<string, string> = { maintenance: "Repairs / maintenance", owner_stay: "Own use", personal_use: "Personal use", closure: "Closed" };
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type Night = { kind: "booking" | "portal" | "blocked"; id: string; label: string; startsOn: string; endsOn: string; href?: string; block?: Block; detail?: string };
type DayInfo = { date: string; night: Night | null; visits: DayUse[]; leaving: Night[] };

export function CalendarWorkspace({ initialStart, today, properties, events, blocks, feeds, dayUses = [], ready, reason, openBlock = false }: { initialStart: string; today: string; properties: Property[]; events: Event[]; blocks: Block[]; feeds: Feed[]; dayUses?: DayUse[]; ready: boolean; reason?: string; openBlock?: boolean }) {
  const router = useRouter();
  const [navigating, navigate] = useTransition();
  const [pending, begin] = useTransition();
  const [message, setMessage] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [blockForm, setBlockForm] = useState<{ block?: Block; from: string; to: string } | null>(openBlock ? { from: today, to: today } : null);
  const [feedForm, setFeedForm] = useState(false);
  const property = properties[0];
  const units = properties.flatMap((item) => item.units);
  const [unitId, setUnitId] = useState(units.length === 1 ? units[0].id : "");
  const monthStart = initialStart;
  const goTo = (value: string) => navigate(() => router.push(`/calendar?start=${value.slice(0, 7)}-01`));
  const inUnit = (itemUnit: string | null) => !unitId || itemUnit === null || itemUnit === unitId;

  // Every night of the visible weeks, with what occupies it.
  const nights = useMemo(() => {
    const list: Night[] = [
      ...blocks.filter((block) => inUnit(block.unitId)).map((block) => ({ kind: "blocked" as const, id: block.id, label: block.reason, startsOn: block.startsOn, endsOn: block.endsOn, block })),
      ...events.filter((event) => inUnit(event.unitId)).map((event) => event.source === "EXTERNAL"
        ? { kind: "portal" as const, id: event.id, label: feeds.find((feed) => feed.id === event.icalFeedId)?.providerName ?? "Portal", startsOn: event.startsOn, endsOn: event.endsOn, detail: event.summary ?? undefined }
        : { kind: "booking" as const, id: event.id, label: event.booking?.guest ?? event.summary ?? "Booking", startsOn: event.startsOn, endsOn: event.endsOn, href: event.booking ? `/reservations/${event.booking.id}` : undefined, detail: event.booking?.arrivalTime ? `arrives ${formatTime(event.booking.arrivalTime)}` : undefined }),
    ];
    // Your own booking wins over a portal closure for the same night, and a block wins over both.
    const rank = { blocked: 0, booking: 1, portal: 2 };
    return list.sort((a, b) => rank[a.kind] - rank[b.kind]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocks, events, feeds, unitId]);

  const gridStart = useMemo(() => { const first = new Date(`${monthStart}T00:00:00Z`); return addDay(monthStart, -((first.getUTCDay() + 6) % 7)); }, [monthStart]);
  const monthEnd = plusMonths(monthStart, 1);
  const days: DayInfo[] = useMemo(() => {
    const out: DayInfo[] = [];
    const last = addDay(monthEnd, (7 - ((new Date(`${monthEnd}T00:00:00Z`).getUTCDay() + 6) % 7)) % 7);
    for (let date = gridStart; date < last; date = addDay(date, 1)) {
      out.push({
        date,
        night: nights.find((night) => night.startsOn <= date && date < night.endsOn) ?? null,
        visits: dayUses.filter((visit) => visit.date === date && inUnit(visit.unitId)),
        leaving: nights.filter((night) => night.kind === "booking" && night.endsOn === date),
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridStart, monthEnd, nights, dayUses, unitId]);

  const monthDays = days.filter((day) => day.date >= monthStart && day.date < monthEnd);
  const counts = { booked: monthDays.filter((day) => day.night?.kind === "booking" || day.night?.kind === "portal").length, blocked: monthDays.filter((day) => day.night?.kind === "blocked").length, visits: monthDays.reduce((sum, day) => sum + day.visits.length, 0) };
  const agenda = [
    ...nights.filter((night) => night.startsOn < monthEnd && night.endsOn > monthStart),
    ...dayUses.filter((visit) => visit.date >= monthStart && visit.date < monthEnd && inUnit(visit.unitId)).map((visit) => ({ kind: "day_use" as const, id: visit.id, label: visit.guest ?? visit.reference, startsOn: visit.date, endsOn: visit.date, href: `/reservations/${visit.id}`, detail: visit.arrivalTime && visit.departureTime ? `${formatTime(visit.arrivalTime)} – ${formatTime(visit.departureTime)}` : "hours not recorded" })),
  ].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const selectedDay = days.find((day) => day.date === selected) ?? null;

  useEffect(() => { if (!message) return; const timer = window.setTimeout(() => setMessage(""), 5000); return () => window.clearTimeout(timer); }, [message]);

  const saveBlock = (form: HTMLFormElement) => {
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    if (data.to < data.from) { setMessage("The last blocked date cannot be before the first."); return; }
    const payload = { propertyId: property.id, unitId: unitId || "", category: data.category, reason: data.reason, notes: data.notes ?? "", startsOn: data.from, endsOn: addDay(data.to, 1) };
    begin(async () => {
      const result = blockForm?.block ? await updateAvailabilityBlock(blockForm.block.id, payload) : await createAvailabilityBlock(payload);
      setMessage(result.ok ? (blockForm?.block ? "Block updated." : "Dates blocked.") : result.error || "Could not save.");
      if (result.ok) { setBlockForm(null); router.refresh(); }
    });
  };
  const removeBlock = async (block: Block) => {
    if (!(await askConfirm({ title: "Remove this block?", message: `${shortDay(block.startsOn)} – ${shortDay(addDay(block.endsOn, -1))} will be open for bookings again.`, confirmLabel: "Remove block", danger: true }))) return;
    begin(async () => { const result = await reopenAvailabilityBlock(block.id); setMessage(result.ok ? "Block removed. Those dates are open again." : result.error || ""); if (result.ok) { setBlockForm(null); setSelected(null); router.refresh(); } });
  };
  const rotateExport = (id: string) => begin(async () => {
    const result = await rotateIcalExportToken(id);
    if (result.ok && result.token) {
      const url = `${window.location.origin}/api/calendar/export/${result.token}`;
      void navigator.clipboard?.writeText(url).catch(() => undefined);
      void showCopyValue({ title: "Your calendar link for the portal", message: "Paste this into the portal's “import calendar” setting so it closes dates you book here. It is shown once and has been copied. Older links stop working.", value: url });
    } else setMessage(result.error || "");
  });

  if (!ready || !property) return <div className="calendar-shell"><div className="setup-banner"><CircleAlert size={20} /><div><strong>Calendar is unavailable</strong><p>{reason ?? "Set up your apartment first."}</p></div></div></div>;

  return <div className="calendar-shell">
    <div className="calendar-toolbar card">
      <div className="calendar-nav">
        <button className="icon-button" aria-label="Previous month" disabled={navigating} onClick={() => goTo(plusMonths(monthStart, -1))}><ChevronLeft size={18} /></button>
        <strong>{fmt(monthStart, { month: "long", year: "numeric" })}</strong>
        <button className="icon-button" aria-label="Next month" disabled={navigating} onClick={() => goTo(plusMonths(monthStart, 1))}><ChevronRight size={18} /></button>
        {today < monthStart || today >= monthEnd ? <button className="button button-secondary button-sm" disabled={navigating} onClick={() => goTo(today)}>Today</button> : null}
      </div>
      <div className="calendar-controls">
        {units.length > 1 ? <select className="select" value={unitId} onChange={(event) => setUnitId(event.target.value)} aria-label="Unit"><option value="">All units</option>{units.map((unit) => <option value={unit.id} key={unit.id}>{unit.name}</option>)}</select> : null}
        <button className="button button-secondary" onClick={() => setBlockForm({ from: today > monthStart ? today : monthStart, to: today > monthStart ? today : monthStart })}><Lock size={15} />Block dates</button>
        <Link className="button button-primary" href="/reservations/new"><Plus size={16} />Add booking</Link>
      </div>
    </div>

    <div className="calendar-legend" aria-label="Legend">
      <span><i className="legend-reservation" />Overnight booking</span>
      <span><i className="legend-dayuse" />Day-use visit</span>
      <span><i className="legend-external" />Booked on a portal</span>
      <span><i className="legend-block" />Blocked</span>
      <span><i className="legend-free" />Available</span>
    </div>

    <section className={`month-grid card${navigating ? " is-loading" : ""}`} aria-label={`${fmt(monthStart, { month: "long", year: "numeric" })} calendar`}>
      <div className="month-head">{WEEKDAYS.map((name) => <span key={name}>{name}</span>)}</div>
      <div className="month-body">
        {days.map((day) => {
          const outside = day.date < monthStart || day.date >= monthEnd;
          const night = day.night;
          const starts = night && (night.startsOn === day.date || (new Date(`${day.date}T00:00:00Z`).getUTCDay() === 1));
          const past = day.date < today;
          return <button key={day.date} type="button" className={`day-cell${outside ? " outside" : ""}${day.date === today ? " today" : ""}${past ? " past" : ""}${night ? ` night-${night.kind}` : " night-free"}`} onClick={() => setSelected(day.date)} aria-label={`${longDay(day.date)}: ${night ? (night.kind === "blocked" ? `blocked, ${night.label}` : `booked, ${night.label}`) : "available"}${day.visits.length ? `, ${day.visits.length} day-use visit${day.visits.length === 1 ? "" : "s"}` : ""}`}>
            <span className="day-number">{Number(day.date.slice(8))}</span>
            {night ? <span className={`night-bar ${night.kind}${night.startsOn === day.date ? " first" : ""}${night.endsOn === addDay(day.date, 1) ? " last" : ""}`}>{starts ? <em>{night.kind === "blocked" ? "Blocked" : night.label}</em> : null}</span> : null}
            {day.visits.length ? <span className="visit-chips">{day.visits.slice(0, 2).map((visit) => <span key={visit.id} className="visit-chip"><Clock size={10} aria-hidden /><em>{visit.arrivalTime ? formatTime(visit.arrivalTime) : "Day-use"}</em></span>)}{day.visits.length > 2 ? <span className="visit-chip more">+{day.visits.length - 2}</span> : null}</span> : null}
          </button>;
        })}
      </div>
    </section>

    <div className="calendar-summary">
      <span><strong>{counts.booked}</strong> nights booked</span>
      <span><strong>{monthDays.length - counts.booked - counts.blocked}</strong> available</span>
      <span><strong>{counts.blocked}</strong> blocked</span>
      <span><strong>{counts.visits}</strong> day-use visits</span>
    </div>

    <section className="card calendar-board" aria-label="This month in a list">
      <div className="calendar-board-heading"><h2>This month</h2><span>{agenda.length} item{agenda.length === 1 ? "" : "s"}</span></div>
      {agenda.length ? <div className="calendar-agenda">{agenda.map((item) => {
        const kindLabel = item.kind === "day_use" ? "Day-use" : item.kind === "blocked" ? "Blocked" : item.kind === "portal" ? "Portal booking" : "Overnight";
        const length = item.kind === "day_use" ? item.detail : `${nightsBetween(item.startsOn, item.endsOn)} night${nightsBetween(item.startsOn, item.endsOn) === 1 ? "" : "s"}`;
        const body = <><div><strong>{item.kind === "day_use" ? shortDay(item.startsOn) : item.kind === "blocked" ? (nightsBetween(item.startsOn, item.endsOn) === 1 ? shortDay(item.startsOn) : `${shortDay(item.startsOn)} – ${shortDay(addDay(item.endsOn, -1))}`) : `${shortDay(item.startsOn)} → ${shortDay(item.endsOn)}`}</strong><span>{kindLabel} · {item.kind === "blocked" ? `${nightsBetween(item.startsOn, item.endsOn)} day${nightsBetween(item.startsOn, item.endsOn) === 1 ? "" : "s"}` : length}</span></div><div><b>{item.kind === "blocked" ? item.label : item.kind === "portal" ? `Closed on ${item.label}` : item.label}</b></div></>;
        return item.href ? <Link key={`${item.kind}-${item.id}`} href={item.href} className={`calendar-event kind-${item.kind}`}>{body}</Link>
          : item.kind === "blocked" && "block" in item && item.block ? <button key={`${item.kind}-${item.id}`} type="button" className="calendar-event kind-blocked" onClick={() => setBlockForm({ block: item.block, from: item.block!.startsOn, to: addDay(item.block!.endsOn, -1) })}>{body}<span className="text-link">Edit</span></button>
          : <div key={`${item.kind}-${item.id}`} className={`calendar-event kind-${item.kind}`}>{body}</div>;
      })}</div> : <div className="empty-state"><div className="empty-icon"><CalendarCheck size={20} /></div><h3>Nothing this month</h3><p>Tap a date on the calendar to add a booking or block it.</p></div>}
    </section>

    <section className="sync-panel card">
      <div><h2>Portal calendars</h2><p>Booked dates from Booking.com or Airbnb appear above. Sync runs every night; press Sync for the latest.</p></div>
      {feeds.length ? <div className="sync-list">{feeds.map((feed) => <div key={feed.id}>
        <span><Link2 size={15} />{feed.providerName} · {feed.enabled ? (feed.syncStatus === "success" ? "connected" : feed.syncStatus) : "off"}</span>
        <small>{feed.lastError ? feed.lastError : `Last synced ${stamp(feed.lastSuccessfulAt)}`}</small>
        <div className="feed-actions">
          <button className="button button-secondary button-sm" disabled={pending || !feed.enabled} onClick={() => begin(async () => { const result = await syncIcalFeed(feed.id); setMessage(result.ok ? `Synced: ${result.id} dates from ${feed.providerName}.` : result.error || ""); router.refresh(); })}><RotateCw size={14} />Sync</button>
          <button className="button button-ghost button-sm" disabled={pending || !feed.enabled} onClick={() => rotateExport(feed.id)} title="Link for the portal to read your bookings"><Copy size={14} />Link for portal</button>
          <button className="button button-ghost button-sm" disabled={pending} onClick={() => begin(async () => { const result = await setIcalFeedEnabled(feed.id, !feed.enabled); setMessage(result.ok ? `${feed.providerName} ${feed.enabled ? "turned off" : "turned on"}.` : result.error || ""); router.refresh(); })}><Power size={14} />{feed.enabled ? "Turn off" : "Turn on"}</button>
          <button className="button button-ghost button-sm danger-text" disabled={pending} aria-label={`Remove ${feed.providerName}`} title="Remove" onClick={async () => { if (await askConfirm({ title: `Remove ${feed.providerName}?`, message: "Its dates will disappear from your calendar. Your own bookings are not affected.", confirmLabel: "Remove", danger: true })) begin(async () => { const result = await retireIcalFeed(feed.id); setMessage(result.ok ? `${feed.providerName} removed.` : result.error || ""); router.refresh(); }); }}><Trash2 size={14} /></button>
        </div>
      </div>)}</div> : <p className="muted">No portal connected.</p>}
      <button className="button button-secondary" onClick={() => setFeedForm(true)}><Link2 size={15} />Connect a portal</button>
    </section>

    {selectedDay ? <Modal title={longDay(selectedDay.date)} description={selectedDay.night ? (selectedDay.night.kind === "blocked" ? "This date is blocked." : "The night is booked.") : "The night is available."} onClose={() => setSelected(null)}>
      <div className="day-sheet">
        {selectedDay.night ? <div className={`day-item ${selectedDay.night.kind}`}>
          {selectedDay.night.kind === "blocked" ? <Lock size={16} /> : <Moon size={16} />}
          <div><strong>{selectedDay.night.kind === "blocked" ? `Blocked: ${selectedDay.night.label}` : selectedDay.night.kind === "portal" ? `Booked on ${selectedDay.night.label}` : selectedDay.night.label}</strong><small>{selectedDay.night.kind === "blocked" ? `${shortDay(selectedDay.night.startsOn)} – ${shortDay(addDay(selectedDay.night.endsOn, -1))}` : `${shortDay(selectedDay.night.startsOn)} → ${shortDay(selectedDay.night.endsOn)}`}{selectedDay.night.detail ? ` · ${selectedDay.night.detail}` : ""}</small></div>
          {selectedDay.night.href ? <Link className="button button-secondary button-sm" href={selectedDay.night.href}>Open</Link> : null}
          {selectedDay.night.block ? <button className="button button-secondary button-sm" type="button" onClick={() => { const block = selectedDay.night!.block!; setSelected(null); setBlockForm({ block, from: block.startsOn, to: addDay(block.endsOn, -1) }); }}>Edit</button> : null}
        </div> : null}
        {selectedDay.leaving.map((night) => <div key={`out-${night.id}`} className="day-item leaving"><LogOut size={16} /><div><strong>{night.label} leaves</strong><small>Check-out day</small></div>{night.href ? <Link className="button button-ghost button-sm" href={night.href}>Open</Link> : null}</div>)}
        {selectedDay.visits.map((visit) => <div key={visit.id} className="day-item day_use"><Clock size={16} /><div><strong>{visit.guest ?? visit.reference}</strong><small>Day-use · {visit.arrivalTime && visit.departureTime ? `${formatTime(visit.arrivalTime)} – ${formatTime(visit.departureTime)}` : "hours not recorded"}</small></div><Link className="button button-ghost button-sm" href={`/reservations/${visit.id}`}>Open</Link></div>)}
        {!selectedDay.night && !selectedDay.visits.length && !selectedDay.leaving.length ? <p className="muted">Nothing booked on this date.</p> : null}
      </div>
      <div className="form-actions day-actions">
        {selectedDay.night?.kind !== "blocked" ? <>
          {!selectedDay.night ? <Link className="button button-primary" href={`/reservations/new?checkIn=${selectedDay.date}&checkOut=${addDay(selectedDay.date, 1)}`}><Moon size={15} />Overnight booking</Link> : null}
          <Link className="button button-secondary" href={`/reservations/new?type=day_use&checkIn=${selectedDay.date}`}><Clock size={15} />Day-use booking</Link>
          {!selectedDay.night ? <button type="button" className="button button-ghost" onClick={() => { const date = selectedDay.date; setSelected(null); setBlockForm({ from: date, to: date }); }}><Lock size={15} />Block</button> : null}
        </> : <button type="button" className="button button-ghost" onClick={() => setSelected(null)}>Close</button>}
      </div>
    </Modal> : null}

    {blockForm ? <Modal title={blockForm.block ? "Edit blocked dates" : "Block dates"} description="Blocked dates are closed for both overnight and day-use bookings." onClose={() => setBlockForm(null)}>
      <form onSubmit={(event) => { event.preventDefault(); if (!pending) saveBlock(event.currentTarget); }}>
        <div className="form-grid">
          <div className="field"><label htmlFor="block-from">First blocked date</label><input id="block-from" name="from" type="date" required defaultValue={blockForm.from} /></div>
          <div className="field"><label htmlFor="block-to">Last blocked date</label><input id="block-to" name="to" type="date" required defaultValue={blockForm.to} /></div>
          <div className="field full"><label htmlFor="block-reason">Reason</label><input id="block-reason" name="reason" required minLength={2} maxLength={240} defaultValue={blockForm.block?.reason} placeholder="e.g. Painting, family visiting" /></div>
          <div className="field"><label htmlFor="block-category">Type</label><select id="block-category" name="category" defaultValue={blockForm.block?.category ?? "maintenance"}>{Object.entries(categories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          <div className="field"><label htmlFor="block-notes">Notes (optional)</label><input id="block-notes" name="notes" maxLength={2000} defaultValue={blockForm.block?.notes ?? ""} /></div>
        </div>
        <div className="form-actions">
          {blockForm.block ? <button type="button" className="button button-ghost danger-text" disabled={pending} onClick={() => removeBlock(blockForm.block!)}><Trash2 size={15} />Remove block</button> : null}
          <button type="button" className="button button-secondary" onClick={() => setBlockForm(null)}>Cancel</button>
          <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : blockForm.block ? "Save" : "Block dates"}</button>
        </div>
      </form>
    </Modal> : null}

    {feedForm ? <Modal title="Connect a portal" description="Paste the calendar (iCal) link from Booking.com, Airbnb or another portal. Its booked dates will show here." onClose={() => setFeedForm(false)}>
      <form onSubmit={(event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); begin(async () => { const result = await createIcalFeed({ ...data, propertyId: property.id, unitId: unitId || "" }); setMessage(result.ok ? "Portal connected. Press Sync to load its dates." : result.error || ""); if (result.ok) { setFeedForm(false); router.refresh(); } }); }}>
        <div className="form-grid">
          <div className="field"><label htmlFor="feed-name">Portal name</label><input id="feed-name" name="providerName" required maxLength={120} placeholder="Booking.com" /></div>
          <div className="field full"><label htmlFor="feed-url">Calendar link (iCal)</label><input id="feed-url" name="feedUrl" type="url" required placeholder="https://…/calendar.ics" /><small className="muted">Only secure https links are accepted. The link is stored privately.</small></div>
        </div>
        <div className="form-actions"><button type="button" className="button button-secondary" onClick={() => setFeedForm(false)}>Cancel</button><button className="button button-primary" disabled={pending}>{pending ? "Saving…" : "Connect"}</button></div>
      </form>
    </Modal> : null}

    {message ? <p className="calendar-message" role="status">{message}</p> : null}
  </div>;
}
