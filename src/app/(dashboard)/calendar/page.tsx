import { PageHeader } from "@/components/layout/page-header";
import { CalendarWorkspace } from "@/features/calendar/calendar-workspace";
import { getCalendarData } from "@/features/calendar/queries";

export const metadata={title:"Calendar"};
const date=(value:Date)=>value.toISOString().slice(0,10);
export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ start?: string; property?: string; unit?: string }> }) {
  const params=await searchParams;const now=new Date();const start=params.start&&/^\d{4}-\d{2}-\d{2}$/.test(params.start)?params.start:date(new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)));const endDate=new Date(`${start}T00:00:00.000Z`);endDate.setUTCMonth(endDate.getUTCMonth()+1);const data=await getCalendarData({startsOn:start,endsOn:date(endDate),propertyId:params.property,unitId:params.unit});
  return <><PageHeader eyebrow="Operations" title="Unified calendar" description="Availability across properties, units, manual blocks and imported channel feeds."/><CalendarWorkspace initialStart={start} properties={data.properties} events={data.events} blocks={data.blocks} feeds={data.feeds} ready={data.ready} reason={data.reason}/></>;
}
