import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { ReservationForm } from "@/features/reservations/reservation-form";
import { load } from "@/features/shared/load";
import { getEnquiryPrefillForUser } from "@/lib/database/repositories/enquiries";
import { getReservationFormOptionsForUser } from "@/lib/database/repositories/reservations";

export const metadata = { title: "New reservation" };

export default async function NewReservationPage({ searchParams }: { searchParams: Promise<{ enquiry?: string; property?: string; unit?: string; checkIn?: string; checkOut?: string }> }) {
  const params = await searchParams;
  const result = await load(async () => {
    const options = await getReservationFormOptionsForUser();
    const prefill = params.enquiry && /^[0-9a-f-]{36}$/i.test(params.enquiry) ? await getEnquiryPrefillForUser(params.enquiry) : null;
    return { ...options, prefill };
  });
  const header = <PageHeader crumbs={[{ label: "Reservations", href: "/reservations" }, { label: "New" }]} title="New reservation" description={result.data?.prefill ? `Converting the enquiry from ${result.data.prefill.guestName}.` : "Record a booking. Availability is checked against reservations, blocks and imported channel calendars."} />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const { properties, prefill } = result.data;
  return <>{header}<ReservationForm properties={properties} enquiryId={prefill?.enquiryId} initial={{ propertyId: prefill?.propertyId || params.property || "", unitId: prefill?.unitId || params.unit || "", checkIn: prefill?.checkIn || params.checkIn || "", checkOut: prefill?.checkOut || params.checkOut || "", adults: prefill?.adults ?? 2, children: prefill?.children ?? 0, status: "confirmed", source: prefill?.source ?? "direct", externalReference: "", totalAmount: prefill?.totalAmount ?? "", paymentDueOn: "", specialRequests: prefill?.specialRequests ?? "", internalNotes: "", guest: prefill?.guest ?? null, guestName: prefill?.guestName, guestEmail: prefill?.guestEmail, guestPhone: prefill?.guestPhone }} /></>;
}
