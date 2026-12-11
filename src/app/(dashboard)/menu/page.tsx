import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { navigation, visibleHrefs } from "@/config/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { getOptionalAccess } from "@/lib/auth/access";
import { roleHasPermission } from "@/lib/auth/access-policy";

export default async function MenuPage() {
  const context = await getOptionalAccess("properties.read").catch(() => null);
  const visible = visibleHrefs(context ? (permission) => roleHasPermission(context.role, permission) : null);
  return <><PageHeader title="All sections" description="Every area of the workspace available to your role." /><div className="list-rows">{navigation.filter((item) => visible.includes(item.href)).map(({ href, label, icon: Icon }) => <Link href={href} key={href} className="list-row"><div style={{ display: "flex", alignItems: "center", gap: 12 }}><span className="menu-row-icon"><Icon size={18} /></span><strong>{label}</strong></div><ChevronRight size={16} className="muted" /></Link>)}</div></>;
}
