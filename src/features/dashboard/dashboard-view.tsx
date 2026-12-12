import Link from "next/link";
import { AlertTriangle, ArrowRight, BedDouble, BrushCleaning, CalendarDays, CircleDollarSign, Clock, Home, LogIn, LogOut, Lock, Phone, Plus, Wallet } from "lucide-react";
import { PaymentBadge } from "@/components/ui/booking-bits";
import type { HomeData, HomeStay } from "@/lib/database/repositories/apartment-home";
import { formatMoney } from "@/lib/operations/money";
import { formatTime } from "@/lib/operations/stays";

const ZONE = "Asia/Kolkata";
const day = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const shortDay = (iso: string) => day(iso, { day: "numeric", month: "short" });

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: ZONE }).format(new Date()));
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
}

/** One guest line inside a "today" card. */
function StayLine({ stay, when, currency }: { stay: HomeStay; when: string; currency: string }) {
  return <li>
    <Link href={`/reservations/${stay.id}`} className="today-row">
      <span className="today-main"><strong>{stay.guest}</strong><small>{when} · {stay.guests} guest{stay.guests === 1 ? "" : "s"}{stay.balanceMinor > 0 ? ` · owes ${formatMoney(stay.balanceMinor, currency)}` : ""}</small></span>
      <ArrowRight size={15} aria-hidden />
    </Link>
    {stay.phone ? <a className="icon-button" href={`tel:${stay.phone}`} aria-label={`Call ${stay.guest}`}><Phone size={15} /></a> : null}
  </li>;
}

function TodayCard({ title, icon: Icon, tone, stays, empty, href, when, currency }: { title: string; icon: typeof LogIn; tone: string; stays: HomeStay[]; empty: string; href: string; when: (stay: HomeStay) => string; currency: string }) {
  return <section className={`today-card tone-${tone}`} aria-labelledby={`${tone}-title`}>
    <Link href={href} className="today-head"><span className="today-icon"><Icon size={17} /></span><h2 id={`${tone}-title`}>{title}</h2><strong className="today-count">{stays.length}</strong></Link>
    {stays.length ? <ul className="today-list">{stays.slice(0, 4).map((stay) => <StayLine key={stay.id} stay={stay} when={when(stay)} currency={currency} />)}{stays.length > 4 ? <li><Link className="text-link" href={href}>+{stays.length - 4} more</Link></li> : null}</ul> : <p className="today-empty">{empty}</p>}
  </section>;
}

export function DashboardHead({ propertyName }: { propertyName?: string | null }) {
  const todayLabel = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: ZONE }).format(new Date());
  return <header className="dash-head">
    <div>
      <p className="dash-date"><CalendarDays size={13} />{todayLabel}</p>
      <h1>Good <span className="script-accent">{greeting()}</span></h1>
      <p>{propertyName ? <>Here&rsquo;s what&rsquo;s happening at {propertyName} today.</> : <>Here&rsquo;s what&rsquo;s happening today.</>}</p>
    </div>
  </header>;
}

export function DashboardView({ data }: { data: HomeData }) {
  const head = <DashboardHead propertyName={data.property?.name} />;
  if (!data.property) return <div className="dash">{head}<div className="card"><div className="empty-state"><div className="empty-icon"><Home size={21} /></div><h3>Set up your apartment</h3><p>Add your apartment&rsquo;s name and address to start taking bookings.</p><Link className="button button-primary" href="/properties/new">Set up apartment</Link></div></div></div>;
  const currency = data.property.currency;
  const free = data.strip.filter((night) => night.state === "free").length;
  const blocked = data.strip.filter((night) => night.state === "blocked").length;

  return <div className="dash">
    {head}

    <nav className="quick-actions" aria-label="Quick actions">
      <Link className="quick-action primary" href="/reservations/new"><Plus size={18} /><span>Add booking</span></Link>
      <Link className="quick-action" href="/payments"><Wallet size={18} /><span>Record payment</span></Link>
      <Link className="quick-action" href="/calendar"><CalendarDays size={18} /><span>View calendar</span></Link>
      <Link className="quick-action" href="/calendar?block=1"><Lock size={18} /><span>Block dates</span></Link>
    </nav>

    {data.feeds.failing.length ? <Link href="/calendar" className="setup-banner danger"><AlertTriangle size={19} /><div><strong>{data.feeds.failing.join(", ")} calendar failed to sync</strong><p>Open the calendar and press Sync, so portal bookings are not missed.</p></div></Link> : null}

    <div className="today-grid">
      <TodayCard title="Arriving today" icon={LogIn} tone="arrive" stays={data.arrivals} empty="No arrivals today." href="/reservations?view=arrivals" currency={currency} when={(stay) => `until ${shortDay(stay.checkOut)}${stay.arrivalTime ? ` · arrives ${formatTime(stay.arrivalTime)}` : ""}`} />
      <TodayCard title="Leaving today" icon={LogOut} tone="leave" stays={data.departures} empty="No departures today." href="/reservations?view=departures" currency={currency} when={(stay) => (stay.departureTime ? `leaves ${formatTime(stay.departureTime)}` : `check-out by ${formatTime(data.property!.checkOut)}`)} />
      <TodayCard title="Staying now" icon={BedDouble} tone="stay" stays={data.staying} empty="No one is staying right now." href="/reservations?view=in_house" currency={currency} when={(stay) => `until ${shortDay(stay.checkOut)}`} />
      <TodayCard title="Day-use today" icon={Clock} tone="dayuse" stays={data.dayUse} empty="No day-use visits today." href="/reservations?view=day_use" currency={currency} when={(stay) => (stay.arrivalTime && stay.departureTime ? `${formatTime(stay.arrivalTime)} – ${formatTime(stay.departureTime)}` : "hours not set")} />
    </div>

    <section className="card strip-card" aria-labelledby="strip-title">
      <div className="dash-card-head"><div><h2 id="strip-title">Next 14 nights</h2><p>{free} available · {blocked} blocked · {data.activeBookings} active booking{data.activeBookings === 1 ? "" : "s"}</p></div><Link href="/calendar" className="text-link">Calendar <ArrowRight size={14} /></Link></div>
      <ol className="night-strip">{data.strip.map((night) => <li key={night.date} className={`strip-${night.state}`} title={`${day(night.date, { weekday: "long", day: "numeric", month: "long" })}: ${night.state === "free" ? "available" : night.label}${night.visits ? ` · ${night.visits} day-use` : ""}`}>
        <span>{day(night.date, { weekday: "narrow" })}</span><strong>{Number(night.date.slice(8))}</strong><i aria-hidden />{night.visits ? <b className="strip-visit" aria-label={`${night.visits} day-use`} /> : null}
      </li>)}</ol>
      <div className="chart-foot"><span><i className="kind-dot strip-free" /> Available</span><span><i className="kind-dot strip-booked" /> Booked</span><span><i className="kind-dot strip-portal" /> Portal</span><span><i className="kind-dot strip-blocked" /> Blocked</span><span><i className="kind-dot strip-visit-dot" /> Day-use</span></div>
    </section>

    <div className="dash-grid">
      <section className="dash-card span-6" aria-labelledby="owed-title">
        <div className="dash-card-head"><div><h2 id="owed-title">Pending payments</h2><p>{data.owing ? (data.owing.count ? `${formatMoney(data.owing.totalMinor, currency)} owed across ${data.owing.count} booking${data.owing.count === 1 ? "" : "s"}` : "Everyone has paid") : "Not available for your role"}</p></div><Link href="/payments" className="text-link">Payments <ArrowRight size={14} /></Link></div>
        {data.owing?.top.length ? <ul className="mini-list">{data.owing.top.map((stay) => <li key={stay.id}><Link href={`/reservations/${stay.id}`}><span><strong>{stay.guest}</strong><small>{stay.stayType === "day_use" ? `Day-use ${shortDay(stay.checkIn)}` : `${shortDay(stay.checkIn)} → ${shortDay(stay.checkOut)}`}</small></span><span className="mini-amount"><strong className="danger-text">{formatMoney(stay.balanceMinor, currency)}</strong><PaymentBadge status={stay.paymentStatus} /></span></Link></li>)}</ul>
          : <div className="empty-state compact"><CircleDollarSign size={20} /><p>No money is owed.</p></div>}
      </section>
      <section className="dash-card span-6" aria-labelledby="upcoming-title">
        <div className="dash-card-head"><div><h2 id="upcoming-title">Coming up</h2><p>Next bookings</p></div><Link href="/reservations" className="text-link">Bookings <ArrowRight size={14} /></Link></div>
        {data.upcoming.length ? <ul className="mini-list">{data.upcoming.map((stay) => <li key={stay.id}><Link href={`/reservations/${stay.id}`}><span className="date-tile"><span>{day(stay.checkIn, { month: "short" })}</span><strong>{day(stay.checkIn, { day: "numeric" })}</strong></span><span className="grow"><strong>{stay.guest}</strong><small>{stay.stayType === "day_use" ? `Day-use${stay.arrivalTime ? ` · ${formatTime(stay.arrivalTime)}` : ""}` : `until ${shortDay(stay.checkOut)}`}</small></span><PaymentBadge status={stay.paymentStatus} /></Link></li>)}</ul>
          : <div className="empty-state compact"><p>Nothing booked in the next 30 days.</p><Link className="button button-primary button-sm" href="/reservations/new"><Plus size={14} />Add booking</Link></div>}
      </section>
    </div>

    {data.openTasks ? <Link href="/housekeeping" className="setup-banner"><BrushCleaning size={19} /><div><strong>{data.openTasks} cleaning task{data.openTasks === 1 ? "" : "s"} to do</strong><p>Open Housekeeping to mark them done.</p></div></Link> : null}
  </div>;
}
