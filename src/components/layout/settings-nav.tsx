"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/settings", label: "Organisation" },
  { href: "/settings/profile", label: "My profile" },
  { href: "/settings/preferences", label: "Preferences" },
  { href: "/settings/security", label: "Security" },
];

export function SettingsNav() {
  const pathname = usePathname();
  return <nav className="settings-nav" aria-label="Settings sections">
    {links.map((link) => <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>{link.label}</Link>)}
  </nav>;
}
