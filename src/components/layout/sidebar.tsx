"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { navGroups, navigation } from "@/config/navigation";
import { Brand } from "./brand";
import { useShell } from "./app-shell";
import { cn, initials } from "@/lib/utils";

export function Sidebar({ visible, workspace }: { visible: string[]; workspace: string }) {
  const pathname = usePathname();
  const { collapsed, toggleCollapsed } = useShell();
  const items = navigation.filter((item) => visible.includes(item.href));
  return <aside className="sidebar" aria-label="Sidebar">
    <div className="sidebar-brand">
      <Brand />
      <button type="button" className="sidebar-collapse" onClick={toggleCollapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
        {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
      </button>
    </div>
    <div className="property-switcher" title={workspace}><span className="ws-avatar" aria-hidden>{initials(workspace)}</span><div><span>Workspace</span><strong>{workspace}</strong></div></div>
    <nav aria-label="Primary navigation">
      {navGroups.map((group) => {
        const groupItems = items.filter((item) => item.group === group);
        if (!groupItems.length) return null;
        return <div className="nav-group" key={group} role="group" aria-label={group}>
          <span className="nav-group-label">{group}</span>
          {groupItems.map(({ label, href, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return <Link key={href} href={href} className={cn("nav-link", active && "active")} aria-current={active ? "page" : undefined} title={collapsed ? label : undefined}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
            </Link>;
          })}
        </div>;
      })}
    </nav>
    <div className="sidebar-foot"><p>Sarion Stays</p><span>Property operations</span></div>
  </aside>;
}
