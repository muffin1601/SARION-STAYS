import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  return <Link href="/dashboard" className={cn("brand", className)} aria-label="Sarion Stays dashboard">
    <Image src="/branding/sarion-stays-emblem.webp" alt="" width={48} height={48} priority className="brand-mark" />
    {!compact && <span><strong>SARION</strong><small>Stays</small></span>}
  </Link>;
}
