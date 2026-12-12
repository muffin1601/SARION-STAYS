import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { ReservationForm } from "@/features/reservations/reservation-form";
import { load } from "@/features/shared/load";
import { getEnquiryPrefillForUser } from "@/lib/database/repositories/enquiries";
import { getReservationFormOptionsForUser } from "@/lib/database/repositories/reservations";
import { findGuestOptionForUser } from "@/lib/database/repositories/guests";

export const metadata = { title: "Add booking" };

export default async function NewReservationPage({ searchParams }: { searchParams: Promise<{ enquiry?: string; property?: string; unit?: string; checkIn?: string; checkOut?: string; type?: string; guest?: string }> }) {
  const params = await searchParams;
  const result = await load(async () => {
    const options = await getReservationFormOptionsForUser();
    const prefill = params.enquiry && /^[0-9a-f-]{36}$/i.test(params.enquiry) ? await getEnquiryPrefillForUser(params.enquiry) : null;
    // Started from a guest's page: that guest is already chosen.
    const guest = params.guest && /^[0-9a-f-]{36}$/i.test(params.guest) ? await findGuestOptionForUser(params.guest) : null;
    return { ...options, prefill, guest };
  });
  const header = <PageHeader crumbs={[{ label: "Bookings", href: "/reservations" }, { label: "Add" }]} title="Add booking" description={result.data?.prefill ? `Converting the enquiry from ${result.data.prefill.guestName}.` : "Pick the guest, the type of stay, the dates and the amount. Clashes with other bookings and blocked dates are checked as you type."} />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  const { properties, prefill, guest } = result.data;
  const date = (value?: string) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "");
  return <>{header}<ReservationForm properties={properties} enquiryId={prefill?.enquiryId} initial={{ propertyId: prefill?.propertyId || params.property || "", unitId: prefill?.unitId || params.unit || "", checkIn: prefill?.checkIn || date(params.checkIn), checkOut: prefill?.checkOut || date(params.checkOut), stayType: params.type === "day_use" ? "day_use" : "overnight", adults: prefill?.adults ?? 2, children: prefill?.children ?? 0, status: "confirmed", source: prefill?.source ?? "direct", externalReference: "", totalAmount: prefill?.totalAmount ?? "", paymentDueOn: "", specialRequests: prefill?.specialRequests ?? "", internalNotes: "", guest: prefill?.guest ?? guest ?? null, guestName: prefill?.guestName, guestEmail: prefill?.guestEmail, guestPhone: prefill?.guestPhone }} /></>;
}
