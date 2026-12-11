import Link from "next/link";
import { Inbox, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { load } from "@/features/shared/load";
import { listEnquiriesForUser } from "@/lib/database/repositories/enquiries";
import { formatDate } from "@/lib/operations/dates";
import { enquirySources } from "@/lib/validations/operations";

export const metadata = { title: "Enquiries" };
const tabs = [["open", "Open"], ["new", "New"], ["contacted", "Contacted"], ["quoted", "Quoted"], ["converted", "Converted"], ["lost", "Lost"], ["all", "All"]] as const;

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  const params = await searchParams;
  const status = tabs.some(([key]) => key === params.status) ? params.status! : "open";
  const page = Math.max(Number.parseInt(params.page || "1", 10) || 1, 1);
  const result = await load(() => listEnquiriesForUser({ status, search: params.q, page }));
  const header = <PageHeader eyebrow="Sales" title="Enquiries" description="Capture booking enquiries, follow up on time and convert them into reservations." actions={<Link href="/enquiries/new" className="button button-primary"><Plus size={17} />New enquiry</Link>} />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const count = (key: string) => key === "open" ? (data.counts.new ?? 0) + (data.counts.contacted ?? 0) + (data.counts.quoted ?? 0) : key === "all" ? Object.values(data.counts).reduce((sum, value) => sum + value, 0) : data.counts[key] ?? 0;
  const totalPages = Math.max(Math.ceil(data.total / data.pageSize), 1);
  const href = (overrides: Record<string, string>) => `/enquiries?${new URLSearchParams({ status, ...(params.q ? { q: params.q } : {}), ...overrides })}`;
  return <>{header}
    <nav className="segmented" aria-label="Enquiry status">{tabs.map(([key, label]) => <Link key={key} href={`/enquiries?status=${key}`} className={status === key ? "active" : undefined}>{label}<small>{count(key)}</small></Link>)}</nav>
    <form className="toolbar"><input type="hidden" name="status" value={status} /><label className="search-field"><Search size={17} /><input name="q" defaultValue={params.q} placeholder="Name, phone or email…" /><span className="sr-only">Search enquiries</span></label><button className="button button-secondary">Search</button></form>
    {data.items.length ? <section className="card table-card"><div className="table-scroll"><table className="data-table"><thead><tr><th>Enquirer</th><th>Requested stay</th><th>Property</th><th>Status</th><th>Follow up</th><th>Assigned</th></tr></thead><tbody>
      {data.items.map((row) => <tr key={row.id}><td><Link className="row-link" href={`/enquiries/${row.id}`}>{row.name}</Link><span className="sub">{row.contact} · {enquirySources[row.source] ?? row.source}</span></td><td>{row.checkIn ? `${formatDate(row.checkIn)} → ${formatDate(row.checkOut)}` : "Dates open"}<span className="sub">{row.guests} guest{row.guests === 1 ? "" : "s"}</span></td><td>{row.property ?? "Any"}</td><td><StatusBadge status={row.status} /></td><td>{formatDate(row.followUpOn)}</td><td>{row.assignedTo ?? "—"}</td></tr>)}
    </tbody></table></div></section> : <div className="card"><EmptyState icon={Inbox} title="No enquiries here" description="New enquiries from phone, WhatsApp, email or walk-ins appear here until they are converted or closed." action={{ label: "New enquiry", href: "/enquiries/new" }} /></div>}
    {data.total > data.pageSize ? <nav className="pagination"><span>Page {data.page} of {totalPages}</span><div>{data.page > 1 ? <Link className="button button-secondary" href={href({ page: String(data.page - 1) })}>Previous</Link> : null}{data.page < totalPages ? <Link className="button button-secondary" href={href({ page: String(data.page + 1) })}>Next</Link> : null}</div></nav> : null}
  </>;
}
