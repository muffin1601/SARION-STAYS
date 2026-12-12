/**
 * Theme preference shared by the pre-paint script and the switcher.
 * The resolved theme lives on <html data-theme="light|dark">; the stored
 * preference (which may be "system") lives on <html data-theme-pref>.
 */
export type ThemePreference = "light" | "dark" | "system";
export const THEME_STORAGE_KEY = "sarion.theme";

/**
 * Runs in <head> before first paint so the page never flashes the wrong theme.
 * Kept dependency-free and tiny: it is inlined into every HTML response.
 */
export const themeInitScript = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var p=localStorage.getItem(k);if(p!=="light"&&p!=="dark")p="system";var d=p==="dark"||(p==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);var r=document.documentElement;r.dataset.theme=d?"dark":"light";r.dataset.themePref=p;r.style.colorScheme=d?"dark":"light";}catch(e){}})();`;
