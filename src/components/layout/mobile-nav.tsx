"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis } from "lucide-react";
import { navigation } from "@/config/navigation";
import { cn } from "@/lib/utils";

export function MobileNav({ hrefs }: { hrefs: string[] }) {
  const pathname = usePathname();
  const items = hrefs.map((href) => navigation.find((item) => item.href === href)!).filter(Boolean);
  return <nav className="mobile-nav" aria-label="Mobile navigation">
    {items.map(({ label, href, icon: Icon }) => <Link key={href} href={href} className={cn(pathname.startsWith(href) && "active")}><Icon size={20} /><span>{label === "Reservations" ? "Bookings" : label === "Housekeeping" ? "Tasks" : label}</span></Link>)}
    <Link href="/menu" className={cn(pathname === "/menu" && "active")}><Ellipsis size={20} /><span>More</span></Link>
  </nav>;
}
