"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { THEME_STORAGE_KEY, type ThemePreference } from "./theme";
import { cn } from "@/lib/utils";

const options: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

const media = () => window.matchMedia("(prefers-color-scheme: dark)");

function readPreference(): ThemePreference {
  const value = document.documentElement.dataset.themePref;
  return value === "light" || value === "dark" ? value : "system";
}

function apply(preference: ThemePreference) {
  const dark = preference === "dark" || (preference === "system" && media().matches);
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.themePref = preference;
  root.style.colorScheme = dark ? "dark" : "light";
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", dark ? "#121211" : "#f4f3f0"));
  window.dispatchEvent(new Event("sarion-theme"));
}

/** Subscribes to theme changes made anywhere on the page (or in another tab). */
function subscribe(callback: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    apply(event.newValue === "light" || event.newValue === "dark" ? event.newValue : "system");
  };
  window.addEventListener("sarion-theme", callback);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener("sarion-theme", callback); window.removeEventListener("storage", onStorage); };
}

export function useTheme() {
  const preference = useSyncExternalStore(subscribe, readPreference, () => "system" as ThemePreference);
  const resolved = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === "dark" ? "dark" : "light", () => "light" as const);

  // Follow the operating system while the preference is "system".
  useEffect(() => {
    if (preference !== "system") return;
    const query = media();
    const onChange = () => apply("system");
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    try { window.localStorage.setItem(THEME_STORAGE_KEY, next); } catch { /* storage unavailable: still apply for this page */ }
    apply(next);
  }, []);

  return { preference, resolved, setPreference };
}

/** Three-way Light / Dark / System control. `compact` renders icon-only segments. */
export function ThemeSwitcher({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { preference, setPreference } = useTheme();
  return <div className={cn("theme-switch", compact && "compact", className)} role="radiogroup" aria-label="Colour theme">
    {options.map(({ value, label, icon: Icon }) => <button key={value} type="button" role="radio" aria-checked={preference === value} aria-label={label} title={label} className={cn(preference === value && "active")} onClick={() => setPreference(value)}>
      <Icon size={15} strokeWidth={1.8} aria-hidden />{compact ? null : <span>{label}</span>}
    </button>)}
  </div>;
}

/** Topbar button + popover listing the three theme options. */
export function ThemeMenu() {
  const { preference, resolved, setPreference } = useTheme();
  const Icon = resolved === "dark" ? Moon : Sun;
  return <details className="theme-menu" id="theme-menu">
    <summary className="icon-button" aria-label="Change colour theme" title="Theme"><Icon size={17} strokeWidth={1.8} /></summary>
    <div className="menu-panel theme-panel" role="menu">
      <p className="menu-label">Appearance</p>
      {options.map(({ value, label, icon: OptionIcon }) => <button key={value} type="button" role="menuitemradio" aria-checked={preference === value} className="menu-item" onClick={(event) => { setPreference(value); (event.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); }}>
        <OptionIcon size={16} strokeWidth={1.8} />{label}{preference === value ? <Check size={15} className="menu-check" /> : null}
      </button>)}
    </div>
  </details>;
}
