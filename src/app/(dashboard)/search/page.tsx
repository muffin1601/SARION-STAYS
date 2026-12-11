import Link from "next/link";
import { Search } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { load } from "@/features/shared/load";
import { globalSearchForUser } from "@/lib/database/repositories/search";
import { formatDate } from "@/lib/operations/dates";

export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const result = await load(() => globalSearchForUser(q));
  const header = <PageHeader title="Search" description="Search your properties and guests." />;
  const form = <form className="toolbar" action="/search"><label className="search-field"><Search size={17} /><input name="q" defaultValue={q} autoFocus placeholder="Guest name, phone, email or property…" /><span className="sr-only">Search</span></label><button className="button button-secondary">Search</button></form>;
  if (result.unavailable) return <>{header}{form}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const empty = !data.properties.length && !data.reservations.length && !data.guests.length && !data.enquiries.length;
  return <>{header}{form}
    {q.trim().length < 2 ? <p className="muted">Type at least two characters.</p> : empty ? <p className="muted">No results for “{q}”.</p> : <div className="search-results">
      {data.reservations.length ? <section className="search-group"><h2>Reservations</h2><div className="list-rows">{data.reservations.map((row) => <Link key={row.id} href={`/reservations/${row.id}`} className="list-row"><div><strong>{row.reference} · {row.guest}</strong><small>{row.property} · {formatDate(row.checkIn)} → {formatDate(row.checkOut)}</small></div><StatusBadge status={row.status} /></Link>)}</div></section> : null}
      {data.guests.length ? <section className="search-group"><h2>Guests</h2><div className="list-rows">{data.guests.map((row) => <Link key={row.id} href={`/guests/${row.id}`} className="list-row"><div><strong>{row.fullName}</strong><small>{[row.phone, row.email].filter(Boolean).join(" · ")}</small></div></Link>)}</div></section> : null}
      {data.enquiries.length ? <section className="search-group"><h2>Enquiries</h2><div className="list-rows">{data.enquiries.map((row) => <Link key={row.id} href={`/enquiries/${row.id}`} className="list-row"><div><strong>{row.name}</strong></div><StatusBadge status={row.status} /></Link>)}</div></section> : null}
      {data.properties.length ? <section className="search-group"><h2>Properties</h2><div className="list-rows">{data.properties.map((row) => <Link key={row.id} href={`/properties/${row.id}`} className="list-row"><div><strong>{row.name}</strong><small>{row.code} · {row.city}</small></div></Link>)}</div></section> : null}
    </div>}
  </>;
}
