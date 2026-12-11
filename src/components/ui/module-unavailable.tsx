import { CircleAlert, DatabaseZap, ShieldCheck } from "lucide-react";
import type { Unavailable } from "@/features/shared/load";

export function ModuleUnavailable({ state }: { state: Unavailable }) {
  const Icon = state.kind === "forbidden" ? ShieldCheck : state.kind === "schema" ? DatabaseZap : CircleAlert;
  const title = state.kind === "forbidden" ? "Restricted area" : state.kind === "schema" ? "Database update required" : "Setup required";
  return <section className="card coming-soon"><div><Icon size={34} /><h2>{title}</h2><p>{state.message}</p></div></section>;
}
