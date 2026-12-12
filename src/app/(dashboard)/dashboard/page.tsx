import Link from "next/link";
import { AlertTriangle, ArrowRight, ArrowUpRight, BedDouble, CalendarDays, CalendarRange, CircleDollarSign, Home, Lock, Phone, Plus, UsersRound, Wallet } from "lucide-react";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { load } from "@/features/shared/load";
import { getApartmentHomeForUser, type Stay, type StayKind } from "@/lib/database/repositories/apartment-home";
import { nightsBetween } from "@/lib/operations/dates";
import { formatMoney } from "@/lib/operations/money";

export const metadata = { title: "Home" };

const ZONE = "Asia/Kolkata";
const nf = new Intl.NumberFormat("en-IN");
const KIND_COLOR: Record<StayKind, string> = { booking: "var(--series-2)", portal: "var(--series-1)", blocked: "var(--series-3)" };
const day = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const longDay = (iso: string) => day(iso, { weekday: "short", day: "numeric", month: "short" });
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: ZONE }).format(new Date()));
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
}

/** The apartment's state tonight, in one line, with what to do next. */
function tonight(current: Stay | null, next: Stay | null, today: string) {
  if (current?.kind === "booking") return { label: "Guest staying", line: `${current.title} · checks out ${longDay(current.endsOn)}`, href: current.href, action: "Open booking" };
  if (current?.kind === "portal") return { label: current.title, line: `Until ${longDay(current.endsOn)} · ${current.detail}`, href: "/reservations/new", action: "Record guest details" };
  if (current?.kind === "blocked") return { label: "Blocked", line: `${current.detail} · open again ${longDay(current.endsOn)}`, href: "/calendar", action: "Open calendar" };
  const free = next ? nightsBetween(today, next.startsOn) : null;
  return { label: "Free tonight", line: next ? `Next guest ${longDay(next.startsOn)}${free ? ` · free for ${plural(free, "night")}` : ""}` : "Nothing booked in the next 60 days", href: "/reservations/new", action: "Add booking" };
}

export default async function HomePage() {
  const result = await load(getApartmentHomeForUser);
  const todayLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: ZONE }).format(new Date());
  const head = <header className="dash-head">
    <div>
      <p className="dash-date"><CalendarRange size={13} />{todayLabel}</p>
      <h1>Good <span className="script-accent">{greeting()}</span></h1>
      <p>{result.data?.property ? <>Here&rsquo;s how {result.data.property.name} is looking.</> : <>Here&rsquo;s how your apartment is looking.</>}</p>
    </div>
    <div className="page-actions">
      <Link className="button button-secondary" href="/calendar"><CalendarDays size={16} />Calendar</Link>
      <Link className="button button-primary" href="/reservations/new"><Plus size={16} />Add booking</Link>
    </div>
  </header>;

  if (result.unavailable) return <div className="dash">{head}<ModuleUnavailable state={result.unavailable} /></div>;
  const data = result.data;
  if (!data.property) return <div className="dash">{head}<div className="card"><div className="empty-state"><div className="empty-icon"><Home size={21} /></div><h3>Set up your apartment</h3><p>Add your apartment&rsquo;s name and address to start taking bookings.</p><Link className="button button-primary" href="/properties/new">Set up apartment</Link></div></div></div>;

  const { property, month, current, next, leavingToday, arrivingToday, upcoming, today } = data;
  const currency = property.currency;
  const now = tonight(current, next, today);

  return <div className="dash">
    {head}

    {data.feeds.failing.length ? <Link href="/calendar" className="setup-banner danger"><AlertTriangle size={19} /><div><strong>{data.feeds.failing.join(", ")} calendar failed to sync</strong><p>Open the calendar to check the link and sync again, so portal bookings are not missed.</p></div></Link> : null}
    {!data.feeds.count ? <Link href="/calendar" className="setup-banner"><CalendarDays size={19} /><div><strong>Connect Airbnb or Booking.com</strong><p>Add your portal calendar link so its bookings show up here automatically.</p></div></Link> : null}

    <section className="metric-grid" aria-label={`${month.label} at a glance`}>
      <Link href="/calendar" className="metric">
        <div className="metric-top">Nights booked · {month.label}<span className="metric-icon"><BedDouble size={16} /></span></div>
        <div className="metric-value">{month.bookedNights}<small>/{month.daysInMonth - month.blockedNights}</small></div>
        <div className="metric-foot"><span>{Math.round(month.occupancy * 100)}% full{month.blockedNights ? ` · ${plural(month.blockedNights, "night")} blocked` : ""}</span></div>
      </Link>
      <Link href="/payments" className="metric">
        <div className="metric-top">Received · {month.label}<span className="metric-icon"><Wallet size={16} /></span></div>
        <div className="metric-value">{month.collectedMinor != null ? formatMoney(month.collectedMinor, currency) : "—"}</div>
        <div className="metric-foot"><span>Payments recorded this month</span></div>
      </Link>
      <Link href="/payments?tab=outstanding" className="metric">
        <div className="metric-top">Still owed<span className="metric-icon"><CircleDollarSign size={16} /></span></div>
        <div className={`metric-value${data.owedMinor ? " danger-text" : ""}`}>{data.owedMinor != null ? formatMoney(data.owedMinor, currency) : "—"}</div>
        <div className="metric-foot"><span>{data.owedMinor ? "Unpaid balances on bookings" : "All bookings settled"}</span></div>
      </Link>
      <Link href="/guests" className="metric">
        <div className="metric-top">Guests on file<span className="metric-icon"><UsersRound size={16} /></span></div>
        <div className="metric-value">{data.guests != null ? nf.format(data.guests) : "—"}</div>
        <div className="metric-foot"><span>Names, phones and IDs</span></div>
      </Link>
    </section>

    <div className="dash-grid">
      <section className="feature-card span-4 feature-col" aria-labelledby="tonight-title">
        <div className="feature-head"><div><h2 id="tonight-title">Tonight</h2><p>{property.name}</p></div><span className="chip">{current?.kind === "blocked" ? <Lock size={11} /> : null}{current ? "Occupied" : "Available"}</span></div>
        <div className="feature-value"><strong className="display-value">{now.label}</strong></div>
        <p>{now.line}</p>
        {current?.kind === "booking" && current.phone ? <a className="button" href={`tel:${current.phone}`}><Phone size={15} />Call {current.title.split(" ")[0]}</a> : null}
        <div className="feature-stats">
          <div><span>Leaving today</span><strong>{leavingToday ? leavingToday.title : "—"}</strong></div>
          <div><span>Arriving today</span><strong>{arrivingToday ? arrivingToday.title : "—"}</strong></div>
          <div><span>Check-in from</span><strong>{property.checkIn}</strong></div>
          <div><span>Check-out by</span><strong>{property.checkOut}</strong></div>
        </div>
        <Link className="button" href={now.href}>{now.action}<ArrowRight size={15} /></Link>
      </section>

      <section className="dash-card span-8" aria-labelledby="upcoming-title">
        <div className="dash-card-head"><div><h2 id="upcoming-title">Coming up</h2><p>Stays and blocked dates in the next 60 days</p></div><Link href="/reservations" className="text-link">All bookings <ArrowUpRight size={14} /></Link></div>
        {upcoming.length ? <ul className="timeline">
          {upcoming.map((stay) => <li key={`${stay.kind}-${stay.id}`}>
            <div className="date-tile"><span>{day(stay.startsOn, { month: "short" })}</span><strong>{day(stay.startsOn, { day: "numeric" })}</strong></div>
            <div className="timeline-main"><strong><Link href={stay.href}>{stay.title}</Link>{stay === current ? " · now" : ""}</strong><span><i className="kind-dot" style={{ background: KIND_COLOR[stay.kind] }} />{stay.detail} · until {longDay(stay.endsOn)}</span></div>
            <span className="timeline-nights">{plural(stay.nights, "night")}</span>
          </li>)}
        </ul> : <div className="empty-state compact"><p>Nothing booked in the next 60 days.</p><Link className="button button-primary" href="/reservations/new"><Plus size={15} />Add booking</Link></div>}
        <div className="chart-foot"><span><i className="kind-dot" style={{ background: KIND_COLOR.booking }} /> Your bookings</span><span><i className="kind-dot" style={{ background: KIND_COLOR.portal }} /> Portal bookings</span><span><i className="kind-dot" style={{ background: KIND_COLOR.blocked }} /> Blocked</span></div>
      </section>
    </div>
  </div>;
}
