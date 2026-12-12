"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ShieldCheck, SlidersHorizontal, UserRound } from "lucide-react";

const links = [
  { href: "/settings", label: "Organisation", icon: Building2 },
  { href: "/settings/profile", label: "My profile", icon: UserRound },
  { href: "/settings/preferences", label: "Preferences", icon: SlidersHorizontal },
  { href: "/settings/security", label: "Password", icon: ShieldCheck },
];

export function SettingsNav() {
  const pathname = usePathname();
  return <nav className="settings-nav" aria-label="Settings sections">
    {links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}><Icon size={15} aria-hidden />{label}</Link>)}
  </nav>;
}
