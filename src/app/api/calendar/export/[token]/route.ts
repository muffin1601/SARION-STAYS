import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma/client";
import { createAvailabilityIcal } from "@/lib/calendar/ical";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{32,}$/.test(token)) return new NextResponse("Not found", { status: 404 });
  const feed = await getPrisma().icalFeed.findFirst({ where: { exportTokenHash: createHash("sha256").update(token).digest("hex"), enabled: true }, select: { id:true, propertyId:true, unitId:true } });
  if (!feed) return new NextResponse("Not found", { status: 404 });
  const scope={propertyId:feed.propertyId,...(feed.unitId?{unitId:feed.unitId}:{})};
  const [events,blocks]=await Promise.all([
    // A portal's own bookings are not echoed back to it: that would block dates it already manages and keep cancelled stays closed until the next sync.
    getPrisma().calendarEvent.findMany({where:{...scope,status:{in:["CONFIRMED","TENTATIVE"]},OR:[{icalFeedId:null},{icalFeedId:{not:feed.id}}]},select:{id:true,startsOn:true,endsOn:true},take:2000}),
    getPrisma().availabilityBlock.findMany({where:{...scope,status:"ACTIVE"},select:{id:true,startsOn:true,endsOn:true},take:2000}),
  ]);
  const body=createAvailabilityIcal([...events.map((event)=>({uid:`event-${event.id}`,startsOn:event.startsOn.toISOString().slice(0,10),endsOn:event.endsOn.toISOString().slice(0,10),summary:"Unavailable"})),...blocks.map((block)=>({uid:`block-${block.id}`,startsOn:block.startsOn.toISOString().slice(0,10),endsOn:block.endsOn.toISOString().slice(0,10),summary:"Unavailable"}))]);
  return new NextResponse(body,{headers:{"content-type":"text/calendar; charset=utf-8","cache-control":"private, max-age=300","content-disposition":"inline; filename=availability.ics","x-content-type-options":"nosniff"}});
}
