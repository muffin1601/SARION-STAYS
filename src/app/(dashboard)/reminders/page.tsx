import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { ReminderBoard } from "@/features/reminders/reminder-board";
import { load } from "@/features/shared/load";
import { getReminderFormOptionsForUser, listRemindersForUser } from "@/lib/database/repositories/reminders";

export const metadata = { title: "Reminders" };
const tabs = [["due", "Due"], ["today", "Today"], ["upcoming", "Upcoming"], ["done", "Completed"]] as const;

export default async function RemindersPage({ searchParams }: { searchParams: Promise<{ tab?: string; mine?: string }> }) {
  const params = await searchParams;
  const tab = tabs.some(([key]) => key === params.tab) ? params.tab! : "due";
  const mine = params.mine === "1";
  const result = await load(async () => {
    const list = await listRemindersForUser({ tab, mine });
    const options = list.canWrite ? await getReminderFormOptionsForUser() : null;
    return { ...list, options };
  });
  const header = <PageHeader eyebrow="Operations" title="Reminders" description="Arrival prep, balance collection and follow-ups, plus your own to-dos. Due items show on the bell in the top bar." />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  const query = (overrides: Record<string, string>) => `/reminders?${new URLSearchParams({ tab, ...(mine ? { mine: "1" } : {}), ...overrides })}`;
  return <>{header}
    <div className="kpi-grid"><article className="card kpi"><span>Overdue</span><strong className={data.counts.overdue ? "danger-text" : undefined}>{data.counts.overdue}</strong><small>Open and past due</small></article><article className="card kpi"><span>Due today</span><strong>{data.counts.dueToday}</strong><small>Open</small></article><article className="card kpi"><span>Upcoming</span><strong>{data.counts.upcoming}</strong><small>After today</small></article></div>
    <nav className="segmented">{tabs.map(([key, label]) => <Link key={key} href={query({ tab: key })} className={tab === key ? "active" : undefined}>{label}</Link>)}<Link href={mine ? `/reminders?tab=${tab}` : query({ mine: "1" })} className={mine ? "active" : undefined} style={{ marginLeft: "auto" }}>{mine ? "✓ Assigned to me" : "Assigned to me"}</Link></nav>
    <ReminderBoard items={data.items} timezone={data.timezone} canWrite={data.canWrite} userId={data.userId} options={data.options} />
  </>;
}
