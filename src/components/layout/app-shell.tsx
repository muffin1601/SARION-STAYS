"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

type ShellState = { collapsed: boolean; toggleCollapsed: () => void; drawerOpen: boolean; setDrawerOpen: (open: boolean) => void };
const ShellContext = createContext<ShellState | null>(null);
const STORAGE_KEY = "sarion.sidebar.collapsed";

export function useShell() {
  const value = useContext(ShellContext);
  if (!value) throw new Error("useShell must be used inside AppShell");
  return value;
}

/** Owns sidebar collapse (desktop, persisted) and the off-canvas drawer (tablet/mobile). */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);

  // Close the drawer whenever the route changes.
  if (lastPath !== pathname) { setLastPath(pathname); if (drawerOpen) setDrawerOpen(false); }

  useEffect(() => {
    // Restore after hydration so server and client markup match.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.localStorage.getItem(STORAGE_KEY) === "1") setCollapsed(true);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setDrawerOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const toggleCollapsed = useCallback(() => setCollapsed((current) => {
    window.localStorage.setItem(STORAGE_KEY, current ? "0" : "1");
    return !current;
  }), []);

  return <ShellContext.Provider value={{ collapsed, toggleCollapsed, drawerOpen, setDrawerOpen }}>
    <div className="app-shell" data-collapsed={collapsed} data-drawer={drawerOpen ? "open" : "closed"}>
      {children}
      <div className="drawer-backdrop" aria-hidden onClick={() => setDrawerOpen(false)} />
    </div>
  </ShellContext.Provider>;
}
