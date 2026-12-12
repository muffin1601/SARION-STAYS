import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { HousekeepingBoard } from "@/features/housekeeping/housekeeping-board";
import { load } from "@/features/shared/load";
import { listHousekeepingForUser } from "@/lib/database/repositories/housekeeping";

export const metadata = { title: "Housekeeping" };

const views = [["today", "Today"], ["upcoming", "Upcoming"], ["pending", "Pending"], ["completed", "Completed"]] as const;

export default async function HousekeepingPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const params = await searchParams;
  const result = await load(() => listHousekeepingForUser({ view: params.view }));
  const header = <PageHeader title="Housekeeping" description="Cleaning after each check-out is added automatically. Add other jobs yourself." />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const data = result.data;
  return <>{header}
    <nav className="segmented" aria-label="Task views">{views.map(([key, label]) => <Link key={key} href={key === "today" ? "/housekeeping" : `/housekeeping?view=${key}`} className={data.view === key ? "active" : undefined} aria-current={data.view === key ? "page" : undefined}>{label}{key !== "completed" && data.counts[key] ? <small>{data.counts[key]}</small> : null}</Link>)}</nav>
    <HousekeepingBoard tasks={data.items} view={data.view} today={data.today} canManage={data.canManage} properties={data.properties} staff={data.staff} />
  </>;
}
