import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { MobileNav } from "@/components/layout/mobile-nav";
import { AppShell } from "@/components/layout/app-shell";
import { DialogHost } from "@/components/ui/dialogs";
import { TableEnhancer } from "@/components/ui/table-enhancer";
import { mobileHrefs, visibleHrefs } from "@/config/navigation";
import { getOptionalAccess } from "@/lib/auth/access";
import { roleHasPermission } from "@/lib/auth/access-policy";
import { isSupabaseConfigured } from "@/lib/env";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma/client";

async function getShellContext() {
  if (!isSupabaseConfigured() || !isPrismaConfigured()) return { visible: visibleHrefs(null), workspace: "Sarion Stays" };
  try {
    const context = await getOptionalAccess("properties.read");
    if (!context) return { visible: visibleHrefs(null), workspace: "Sarion Stays" };
    const settings = await getPrisma().organisationSettings.findUnique({ where: { organisationId: context.organisationId }, select: { businessName: true } });
    return { visible: visibleHrefs((permission) => roleHasPermission(context.role, permission)), workspace: settings?.businessName ?? "Sarion Stays" };
  } catch {
    return { visible: visibleHrefs(null), workspace: "Sarion Stays" };
  }
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { visible, workspace } = await getShellContext();
  return <AppShell><Sidebar visible={visible} workspace={workspace} /><Header /><main className="main-content" id="main"><div className="content-width">{children}</div></main><MobileNav hrefs={mobileHrefs(visible)} /><DialogHost /><TableEnhancer /></AppShell>;
}
