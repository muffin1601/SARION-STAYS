"use client";

import Link from "next/link";
import { CircleAlert, RotateCw } from "lucide-react";

export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <section className="card empty-state" role="alert">
    <div className="empty-icon" style={{ background: "var(--danger-soft)", borderColor: "var(--danger-line)", color: "var(--danger)" }}><CircleAlert size={22} /></div>
    <h3>This page could not be loaded</h3>
    <p>Something went wrong while fetching data. Your records are unchanged. Try again, or go back to the dashboard.</p>
    <div className="action-bar" style={{ justifyContent: "center" }}>
      <button type="button" className="button button-primary" onClick={reset}><RotateCw size={15} />Try again</button>
      <Link className="button button-secondary" href="/dashboard">Go to dashboard</Link>
    </div>
  </section>;
}
