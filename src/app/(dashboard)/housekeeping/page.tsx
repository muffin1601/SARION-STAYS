import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { HousekeepingBoard } from "@/features/housekeeping/housekeeping-board";
import { load } from "@/features/shared/load";
import { listHousekeepingForUser } from "@/lib/database/repositories/housekeeping";
import { addDays, formatDate } from "@/lib/operations/dates";

export const metadata = { title: "Housekeeping" };

export default async function HousekeepingPage({ searchParams }: { searchParams: Promise<{ date?: string; property?: string; status?: string; mine?: string }> }) {
  const params = await searchParams;
  const result = await load(() => listHousekeepingForUser({ date: params.date, propertyId: params.property || undefined, status: params.status, mine: params.mine === "1" }));
  const header = <PageHeader eyebrow="Operations" title="Housekeeping" description="Turnovers and cleaning tasks by day. Housekeepers can claim, start and complete tasks from their phone." />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const href = (overrides: Record<string, string | undefined>) => { const merged = { date: data.date, property: params.property, status: params.status, mine: params.mine, ...overrides }; return `/housekeeping?${new URLSearchParams(Object.entries(merged).filter((entry): entry is [string, string] => Boolean(entry[1])))}`; };
  const open = data.items.filter((task) => task.status === "pending" || task.status === "in_progress").length;
  return <>{header}
    <div className="calendar-toolbar card" style={{ marginBottom: 14 }}>
      <div className="calendar-nav"><Link className="icon-button" aria-label="Previous day" href={href({ date: addDays(data.date, -1) })}><ChevronLeft size={18} /></Link><strong>{data.date === data.today ? "Today" : formatDate(data.date)}</strong><Link className="icon-button" aria-label="Next day" href={href({ date: addDays(data.date, 1) })}><ChevronRight size={18} /></Link>{data.date !== data.today ? <Link className="button button-secondary" href={href({ date: data.today })}>Today</Link> : null}</div>
      <form className="calendar-controls"><input type="hidden" name="date" value={data.date} />
        {data.properties.length > 1 ? <select className="select" name="property" defaultValue={params.property || ""} aria-label="Property"><option value="">All properties</option>{data.properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</select> : null}
        <select className="select" name="status" defaultValue={params.status || "open"} aria-label="Status"><option value="open">Open</option><option value="completed">Completed</option><option value="all">All</option></select>
        <label className="checkbox-row" style={{ alignItems: "center" }}><input type="checkbox" name="mine" value="1" defaultChecked={params.mine === "1"} style={{ marginTop: 0 }} /><span>Mine</span></label>
        <button className="button button-secondary">Apply</button></form>
    </div>
    <p className="muted" style={{ margin: "0 0 12px" }}>{open} open task{open === 1 ? "" : "s"}{data.date === data.today && (params.status ?? "open") === "open" ? ", including any carried over from earlier days" : ""}.</p>
    <HousekeepingBoard tasks={data.items} date={data.date} canManage={data.canManage} properties={data.properties} staff={data.staff} />
  </>;
}
