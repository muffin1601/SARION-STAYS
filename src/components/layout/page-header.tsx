import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

export function PageHeader({ eyebrow, title, description, actions, crumbs }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode; crumbs?: { label: string; href?: string }[] }) {
  return <div className="page-header">
    <div>
      {crumbs ? <nav className="breadcrumbs" aria-label="Breadcrumb">{crumbs.map((crumb, index) => <span key={crumb.label}>{index ? <ChevronRight size={13} /> : null}{crumb.href ? <Link href={crumb.href}>{crumb.label}</Link> : <span>{crumb.label}</span>}</span>)}</nav> : null}
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h1>{title}</h1>{description ? <p className="page-description">{description}</p> : null}
    </div>
    {actions ? <div className="page-actions">{actions}</div> : null}
  </div>;
}
