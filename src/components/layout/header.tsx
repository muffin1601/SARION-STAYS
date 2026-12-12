import Link from "next/link";
import { Bell, KeyRound, LogOut, Search, Settings, SlidersHorizontal, UserRound } from "lucide-react";
import { Brand } from "./brand";
import { MenuCloser, MenuToggle, SearchShortcut, TopbarTitle } from "./topbar-parts";
import { ThemeMenu } from "@/components/theme/theme-switcher";
import { getViewer } from "@/lib/auth";
import { logout } from "@/features/auth/actions";
import { countDueRemindersForUser } from "@/lib/database/repositories/reminders";
import { isPrismaConfigured } from "@/lib/prisma/client";
import { initials } from "@/lib/utils";
import { isSectionEnabled } from "@/config/features";

export async function Header() {
  const viewer = await getViewer();
  const label = viewer?.user_metadata?.full_name || viewer?.email || "Setup mode";
  const showReminders = isSectionEnabled("reminders");
  const due = showReminders && viewer && isPrismaConfigured() ? await countDueRemindersForUser() : 0;
  return <header className="topbar">
    <MenuToggle />
    <Brand compact className="mobile-brand" />
    <TopbarTitle />
    <form className="global-search" action="/search" role="search"><Search size={16} aria-hidden /><input name="q" aria-label="Search bookings and guests" placeholder="Search bookings, guests…" disabled={!viewer} /><kbd aria-hidden>Ctrl K</kbd></form>
    <SearchShortcut />
    <div className="topbar-actions">
      <ThemeMenu />
      <MenuCloser targetId="theme-menu" />
      {showReminders ? <Link className="icon-button bell-link" href="/reminders" aria-label={due ? `${due} reminder${due === 1 ? "" : "s"} due` : "Reminders"}><Bell size={18} />{due ? <span className="bell-count">{due > 99 ? "99+" : due}</span> : null}</Link> : null}
      <details className="account-menu" id="account-menu">
        <summary className="account-chip" aria-label="Account menu"><span>{initials(label)}</span><span className="account-text"><strong>{label}</strong><small>{viewer ? "Account" : "Configuration required"}</small></span></summary>
        <div className="menu-panel" role="menu">
          <div className="menu-head"><strong>{viewer ? viewer.user_metadata?.full_name || "Signed in" : "Setup mode"}</strong><small>{viewer?.email ?? "Not signed in"}</small></div>
          <Link className="menu-item" role="menuitem" href="/settings/profile"><UserRound size={16} />My profile</Link>
          <Link className="menu-item" role="menuitem" href="/settings/security"><KeyRound size={16} />Change password</Link>
          <Link className="menu-item" role="menuitem" href="/settings/preferences"><SlidersHorizontal size={16} />Preferences</Link>
          <Link className="menu-item" role="menuitem" href="/settings"><Settings size={16} />Workspace settings</Link>
          {viewer ? <><div className="menu-sep" /><form action={logout}><button className="menu-item danger" role="menuitem" type="submit"><LogOut size={16} />Sign out</button></form></> : null}
        </div>
      </details>
      <MenuCloser targetId="account-menu" />
    </div>
  </header>;
}
