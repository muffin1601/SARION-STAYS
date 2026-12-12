"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, Home, ShieldCheck, SlidersHorizontal, UserRound } from "lucide-react";

const links = [
  { href: "/settings", label: "Business & data", icon: Building2 },
  { href: "/properties", label: "Apartment", icon: Home },
  { href: "/settings/profile", label: "My profile", icon: UserRound },
  { href: "/settings/security", label: "Password", icon: ShieldCheck },
  { href: "/settings/preferences", label: "Appearance", icon: SlidersHorizontal },
];

export function SettingsNav() {
  const pathname = usePathname();
  return <nav className="settings-nav" aria-label="Settings sections">
    {links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} aria-current={pathname === href || (href === "/properties" && pathname.startsWith("/properties")) ? "page" : undefined}><Icon size={15} aria-hidden />{label}</Link>)}
  </nav>;
}
