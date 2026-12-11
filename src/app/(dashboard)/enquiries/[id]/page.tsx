import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRightLeft } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { StatusBadge } from "@/components/ui/status-badge";
import { EnquiryForm } from "@/features/enquiries/enquiry-form";
import { load } from "@/features/shared/load";
import { getEnquiryForUser, getEnquiryFormOptionsForUser } from "@/lib/database/repositories/enquiries";

export const metadata = { title: "Enquiry" };

export default async function EnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const result = await load(async () => {
    const detail = await getEnquiryForUser(id);
    if (!detail) return null;
    const options = detail.canWrite ? await getEnquiryFormOptionsForUser() : { properties: [], staff: [] };
    return { ...detail, ...options };
  });
  if (result.unavailable) return <><PageHeader title="Enquiry" /><ModuleUnavailable state={result.unavailable} /></>;
  if (!result.data) notFound();
  const { enquiry, properties, staff, canWrite } = result.data;
  const converted = enquiry.status === "converted";
  return <>
    <PageHeader crumbs={[{ label: "Enquiries", href: "/enquiries" }, { label: enquiry.name }]} title={enquiry.name} description={[enquiry.phone, enquiry.email].filter(Boolean).join(" · ")} actions={<><StatusBadge status={enquiry.status} />{converted && enquiry.reservation ? <Link className="button button-secondary" href={`/reservations/${enquiry.reservation.id}`}>View {enquiry.reservation.reference}</Link> : canWrite && enquiry.status !== "lost" ? <Link className="button button-primary" href={`/reservations/new?enquiry=${enquiry.id}`}><ArrowRightLeft size={16} />Convert to reservation</Link> : null}</>} />
    {converted ? <div className="setup-banner"><div><strong>Converted</strong><p>This enquiry became reservation {enquiry.reservation?.reference ?? ""}. It is now read-only.</p></div></div> : null}
    <EnquiryForm id={enquiry.id} initial={enquiry} properties={properties} staff={staff} readOnly={converted || !canWrite} />
  </>;
}
