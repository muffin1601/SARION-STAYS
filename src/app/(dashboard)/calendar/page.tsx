import { PageHeader } from "@/components/layout/page-header";
import { CalendarWorkspace } from "@/features/calendar/calendar-workspace";
import { getCalendarData } from "@/features/calendar/queries";
import { addDays, addMonths, startOfMonth, todayInZone } from "@/lib/operations/dates";

export const metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ start?: string; block?: string }> }) {
  const params = await searchParams;
  const today = todayInZone();
  const start = params.start && /^\d{4}-\d{2}-\d{2}$/.test(params.start) ? startOfMonth(params.start) : startOfMonth(today);
  // The grid shows whole weeks, so load a week either side of the month.
  const data = await getCalendarData({ startsOn: addDays(start, -7), endsOn: addDays(addMonths(start, 1), 7) });
  return <>
    <PageHeader title="Calendar" description="Tap a date to see who is staying, add a booking or block it." />
    <CalendarWorkspace initialStart={start} today={today} properties={data.properties} events={data.events} blocks={data.blocks} feeds={data.feeds} dayUses={data.dayUses} ready={data.ready} reason={data.reason} openBlock={params.block === "1"} />
  </>;
}
