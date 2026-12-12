import Link from "next/link";
import { Download, FileUp, Plus, Search, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { load } from "@/features/shared/load";
import { listGuestsForUser } from "@/lib/database/repositories/guests";
import { cn, initials } from "@/lib/utils";

export const metadata = { title: "Guests" };

export default async function GuestsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const params = await searchParams;
  const page = Math.max(Number.parseInt(params.page || "1", 10) || 1, 1);
  const result = await load(() => listGuestsForUser({ search: params.q, page }));
  const header = <PageHeader eyebrow="Operations" title="Guests" description="Your guest records: contact details, ID and notes from previous stays." actions={<><a href="/api/guests/export" className="button button-ghost"><Download size={16} />Export CSV</a><Link href="/guests/import" className="button button-secondary"><FileUp size={16} />Import CSV</Link><Link href="/guests/new" className="button button-primary"><Plus size={17} />Add guest</Link></>} />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const totalPages = Math.max(Math.ceil(data.total / data.pageSize), 1);
  const pageHref = (target: number) => `/guests?${new URLSearchParams({ ...(params.q ? { q: params.q } : {}), page: String(target) })}`;
  return <>{header}
    <form className="toolbar"><label className="search-field"><Search size={17} /><input name="q" defaultValue={params.q} placeholder="Name, phone or email…" /><span className="sr-only">Search guests</span></label><button className="button button-secondary">Search</button></form>
    {data.items.length ? <section className="card table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>Guest</th><th>Contact</th><th>Location</th><th>Notes</th></tr></thead><tbody>
      {data.items.map((row) => <tr key={row.id}><td><div className="person"><span className={cn("avatar", row.isVip && "vip")} aria-hidden>{initials(row.fullName)}</span><div><Link className="row-link" href={`/guests/${row.id}`}>{row.fullName}</Link>{row.isVip ? <span className="vip-tag">VIP</span> : null}</div></div></td><td>{row.phone || "—"}<span className="sub">{row.email || ""}</span></td><td>{row.location || "—"}</td><td className="muted">{row.notesPreview}</td></tr>)}
    </tbody></table></div></section> : <div className="card"><EmptyState icon={UsersRound} title={params.q ? "No matching guests" : "No guests yet"} description={params.q ? "Try another name, phone number or email." : "Import your previous guests from a CSV file, or add them one by one."} action={params.q ? undefined : { label: "Import from CSV", href: "/guests/import" }} /></div>}
    {data.total > data.pageSize ? <nav className="pagination"><span>Page {data.page} of {totalPages} · {data.total} guests</span><div>{data.page > 1 ? <Link className="button button-secondary" href={pageHref(data.page - 1)}>Previous</Link> : null}{data.page < totalPages ? <Link className="button button-secondary" href={pageHref(data.page + 1)}>Next</Link> : null}</div></nav> : null}
  </>;
}
