"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { navigation } from "@/config/navigation";
import { useShell } from "./app-shell";

const extraTitles: Record<string, string> = { "/search": "Search", "/menu": "All sections", "/properties": "Settings" };

export function MenuToggle() {
  const { drawerOpen, setDrawerOpen } = useShell();
  return <button type="button" className="icon-button menu-toggle" onClick={() => setDrawerOpen(!drawerOpen)} aria-label="Open navigation" aria-expanded={drawerOpen}><Menu size={18} /></button>;
}

/** Section name for the current route, shown in the topbar. */
export function TopbarTitle() {
  const pathname = usePathname();
  const item = navigation.find((entry) => pathname === entry.href || pathname.startsWith(`${entry.href}/`));
  const title = item?.label ?? extraTitles[pathname] ?? (pathname.startsWith("/properties") ? "Settings" : "");
  if (!title) return null;
  return <span className="topbar-title"><strong>{title}</strong><small>{item?.group ?? "Sarion Stays"}</small></span>;
}

/** Focuses global search on "/" or Ctrl/Cmd+K. */
export function SearchShortcut() {
  const bound = useRef(false);
  useEffect(() => {
    if (bound.current) return;
    bound.current = true;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if ((event.key === "/" && !typing) || (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey))) {
        const input = document.querySelector<HTMLInputElement>(".global-search input");
        if (input && !input.disabled) { event.preventDefault(); input.focus(); input.select(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); bound.current = false; };
  }, []);
  return null;
}

/** Closes the account <details> menu on outside click or Escape. */
export function MenuCloser({ targetId }: { targetId: string }) {
  useEffect(() => {
    const close = (event: Event) => {
      const menu = document.getElementById(targetId) as HTMLDetailsElement | null;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", close); };
  }, [targetId]);
  return null;
}
