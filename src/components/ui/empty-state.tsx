import type { LucideIcon } from "lucide-react";
import Link from "next/link";

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: { label: string; href: string } }) {
  return <div className="empty-state">
    <div className="empty-icon"><Icon size={22} /></div>
    <h3>{title}</h3><p>{description}</p>
    {action ? <Link className="button button-primary" href={action.href}>{action.label}</Link> : null}
  </div>;
}
