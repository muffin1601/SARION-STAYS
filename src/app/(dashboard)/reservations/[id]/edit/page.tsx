import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { ReservationForm } from "@/features/reservations/reservation-form";
import { load } from "@/features/shared/load";
import { getReservationForEditForUser } from "@/lib/database/repositories/reservations";

export const metadata = { title: "Edit reservation" };

export default async function EditReservationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await load(() => getReservationForEditForUser(id));
  if (result.unavailable) return <><PageHeader title="Edit reservation" /><ModuleUnavailable state={result.unavailable} /></>;
  if (!result.data) notFound();
  const { properties, reservation } = result.data;
  if (!["tentative", "confirmed", "checked_in"].includes(reservation.status)) return <><PageHeader title={`Edit ${reservation.reference}`} /><section className="card coming-soon"><div><h2>This reservation is closed</h2><p>Checked-out, cancelled and no-show reservations can no longer be edited.</p></div></section></>;
  return <><PageHeader crumbs={[{ label: "Reservations", href: "/reservations" }, { label: reservation.reference, href: `/reservations/${id}` }, { label: "Edit" }]} title={`Edit ${reservation.reference}`} /><ReservationForm properties={properties} reservationId={id} lockedStatus={reservation.status === "checked_in" ? "checked_in" : undefined} initial={{ ...reservation, guest: reservation.guest }} /></>;
}
