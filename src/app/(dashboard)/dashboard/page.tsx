import { ModuleUnavailable } from "@/components/ui/module-unavailable";
import { DashboardHead, DashboardView } from "@/features/dashboard/dashboard-view";
import { load } from "@/features/shared/load";
import { getApartmentHomeForUser } from "@/lib/database/repositories/apartment-home";

export const metadata = { title: "Dashboard" };

export default async function HomePage() {
  const result = await load(getApartmentHomeForUser);
  if (result.unavailable) return <div className="dash"><DashboardHead /><ModuleUnavailable state={result.unavailable} /></div>;
  return <DashboardView data={result.data} />;
}
