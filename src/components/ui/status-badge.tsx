import { cn } from "@/lib/utils";

const positive = new Set(["active", "confirmed", "checked_in", "completed", "done", "converted", "recorded", "success", "payment"]);
const neutral = new Set(["archived", "inactive", "checked_out", "cancelled", "dismissed", "void", "lost", "disabled", "low"]);
const danger = new Set(["no_show", "overdue", "urgent", "error", "refund"]);

export function StatusBadge({ status, label, tone: forced }: { status: string; label?: string; tone?: "positive" | "neutral" | "warning" | "danger" }) {
  const tone = forced ?? (positive.has(status) ? "positive" : neutral.has(status) ? "neutral" : danger.has(status) ? "danger" : "warning");
  return <span className={cn("status-badge", `status-${tone}`)}><span aria-hidden />{label ?? status.replaceAll("_", " ")}</span>;
}
