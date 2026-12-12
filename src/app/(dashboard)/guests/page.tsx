import Link from "next/link";
import { Plus, Search, UsersRound, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { load } from "@/features/shared/load";
import { listGuestsForUser } from "@/lib/database/repositories/guests";
import { formatDate } from "@/lib/operations/dates";
import { formatMoney } from "@/lib/operations/money";
import { cn, initials } from "@/lib/utils";

export const metadata = { title: "Guests" };

export default async function GuestsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const params = await searchParams;
  const page = Math.max(Number.parseInt(params.page || "1", 10) || 1, 1);
  const result = await load(() => listGuestsForUser({ search: params.q, page }));
  const header = <PageHeader title="Guests" description="Everyone who has stayed, with their bookings and what they have paid." actions={<Link href="/guests/new" className="button button-primary"><Plus size={17} />Add guest</Link>} />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const totalPages = Math.max(Math.ceil(data.total / data.pageSize), 1);
  const pageHref = (target: number) => `/guests?${new URLSearchParams({ ...(params.q ? { q: params.q } : {}), page: String(target) })}`;
  return <>{header}
    <form className="filter-bar card"><label className="search-field grow"><Search size={17} /><input name="q" defaultValue={params.q} placeholder="Name, phone or email" /><span className="sr-only">Search guests</span></label><div className="filter-actions"><button className="button button-secondary">Search</button>{params.q ? <Link className="button button-ghost" href="/guests"><X size={15} />Clear</Link> : null}</div></form>
    {data.items.length ? <section className="card table-card"><div className="table-scroll"><table className="data-table" data-nosort><thead><tr><th>Guest</th><th>Phone</th><th className="num">Bookings</th><th>Last stay</th><th className="num">Total value</th><th className="num">Owes</th></tr></thead><tbody>
      {data.items.map((row) => <tr key={row.id}>
        <td><div className="person"><span className={cn("avatar", row.isVip && "vip")} aria-hidden>{initials(row.fullName)}</span><div><Link className="row-link" href={`/guests/${row.id}`}>{row.fullName}</Link>{row.isVip ? <span className="vip-tag">VIP</span> : null}{row.notesPreview ? <span className="sub">{row.notesPreview}</span> : null}</div></div></td>
        <td>{row.phone ? <a href={`tel:${row.phone}`}>{row.phone}</a> : <span className="muted">—</span>}</td>
        <td className="num">{row.stays}</td>
        <td>{row.lastStay ? formatDate(row.lastStay) : <span className="muted">—</span>}</td>
        <td className="num">{formatMoney(row.valueMinor)}</td>
        <td className={`num ${row.owedMinor ? "danger-text" : "muted"}`}>{formatMoney(row.owedMinor)}</td>
      </tr>)}
    </tbody></table></div></section> : <div className="card"><EmptyState icon={UsersRound} title={params.q ? "No matching guests" : "No guests yet"} description={params.q ? "Try another name or phone number." : "Guests are added when you make a booking, or here."} action={params.q ? undefined : { label: "Add guest", href: "/guests/new" }} /></div>}
    {data.total > data.pageSize ? <nav className="pagination"><span>Page {data.page} of {totalPages} · {data.total} guests</span><div>{data.page > 1 ? <Link className="button button-secondary" href={pageHref(data.page - 1)}>Previous</Link> : null}{data.page < totalPages ? <Link className="button button-secondary" href={pageHref(data.page + 1)}>Next</Link> : null}</div></nav> : null}
  </>;
}
