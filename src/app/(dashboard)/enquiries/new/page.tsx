import { PageHeader } from "@/components/layout/page-header";
import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { EnquiryForm, emptyEnquiry } from "@/features/enquiries/enquiry-form";
import { load } from "@/features/shared/load";
import { getEnquiryFormOptionsForUser } from "@/lib/database/repositories/enquiries";

export const metadata = { title: "New enquiry" };

export default async function NewEnquiryPage() {
  const result = await load(getEnquiryFormOptionsForUser);
  const header = <PageHeader crumbs={[{ label: "Enquiries", href: "/enquiries" }, { label: "New" }]} title="New enquiry" />;
  if (result.unavailable) return <>{header}<ModuleUnavailable state={result.unavailable} /></>;
  return <>{header}<EnquiryForm initial={emptyEnquiry} properties={result.data.properties} staff={result.data.staff} /></>;
}
