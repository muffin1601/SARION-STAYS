"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { navigation, type NavItem } from "@/config/navigation";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Brand } from "./brand";
import { useShell } from "./app-shell";
import { cn, initials } from "@/lib/utils";

/** Two sections keep a short menu scannable: day-to-day work, then workspace administration. */
const sections: { label: string; match: (item: NavItem) => boolean }[] = [
  { label: "Menu", match: (item) => item.group !== "Workspace" },
  { label: "Workspace", match: (item) => item.group === "Workspace" },
];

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
    <nav aria-label="Primary navigation">
      {sections.map((section) => {
        const sectionItems = items.filter(section.match);
        if (!sectionItems.length) return null;
        return <div className="nav-group" key={section.label} role="group" aria-label={section.label}>
          <span className="nav-group-label">{section.label}</span>
          {sectionItems.map(({ label, href, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return <Link key={href} href={href} className={cn("nav-link", active && "active")} aria-current={active ? "page" : undefined} aria-label={collapsed ? label : undefined}>
              <Icon size={18} strokeWidth={1.8} aria-hidden /><span>{label}</span>
              <em className="nav-tip" aria-hidden>{label}</em>
            </Link>;
          })}
        </div>;
      })}
    </nav>
    <div className="sidebar-foot">
      <div className="sidebar-workspace" title={workspace}><span className="ws-avatar" aria-hidden>{initials(workspace)}</span><div><strong>{workspace}</strong><span>Private host workspace</span></div></div>
      <ThemeSwitcher compact />
    </div>
  </aside>;
}
