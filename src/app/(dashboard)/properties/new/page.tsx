import { PageHeader } from "@/components/layout/page-header";
import { PropertyForm } from "@/features/properties/property-form";
import { isSupabaseConfigured } from "@/lib/env";
import { isPrismaConfigured } from "@/lib/prisma/client";
export const metadata={title:"Add property"};
export default function NewPropertyPage(){return <><PageHeader title="Add a new property" description="Create the physical property first, then configure its independently rentable units." crumbs={[{label:"Properties",href:"/properties"},{label:"New property"}]}/><PropertyForm configured={isSupabaseConfigured()&&isPrismaConfigured()}/></>}
