"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Progressive enhancement for every `.data-table` in the main content:
 * 1. Copies each column heading into `data-label` on its cells, so tables can
 *    re-flow into labelled cards on small screens (CSS in globals.css).
 * 2. Makes headings sortable (click / Enter) when the whole result set is on
 *    screen. Tables on a paginated page are left unsorted, so a sort can never
 *    suggest it covers rows that are on other pages. Opt out with data-nosort.
 */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const numeric = (value: string) => { const cleaned = value.replace(/[^\d.\-]/g, ""); return cleaned && /\d/.test(cleaned) ? Number(cleaned) : null; };

function enhance(table: HTMLTableElement, sortable: boolean) {
  const heads = Array.from(table.tHead?.rows[0]?.cells ?? []);
  const labels = heads.map((th) => th.textContent?.trim() ?? "");
  for (const body of Array.from(table.tBodies)) for (const row of Array.from(body.rows)) {
    Array.from(row.cells).forEach((cell, index) => { if (labels[index] && cell.getAttribute("data-label") !== labels[index]) cell.setAttribute("data-label", labels[index]); });
  }
  table.classList.add("responsive-table");
  if (!sortable || table.dataset.sortReady || table.hasAttribute("data-nosort")) return;
  table.dataset.sortReady = "1";
  heads.forEach((th, index) => {
    if (!labels[index]) return;
    th.classList.add("sortable");
    th.tabIndex = 0;
    th.setAttribute("aria-sort", "none");
    const sort = () => {
      const direction = th.getAttribute("aria-sort") === "ascending" ? "descending" : "ascending";
      heads.forEach((other) => other.setAttribute("aria-sort", "none"));
      th.setAttribute("aria-sort", direction);
      const body = table.tBodies[0];
      if (!body) return;
      const rows = Array.from(body.rows);
      rows.sort((a, b) => {
        const x = a.cells[index]?.textContent?.trim() ?? "", y = b.cells[index]?.textContent?.trim() ?? "";
        const nx = numeric(x), ny = numeric(y);
        const result = nx !== null && ny !== null && th.classList.contains("num") ? nx - ny : collator.compare(x, y);
        return direction === "ascending" ? result : -result;
      });
      rows.forEach((row) => body.appendChild(row));
    };
    th.addEventListener("click", sort);
    th.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); sort(); } });
  });
}

export function TableEnhancer() {
  const pathname = usePathname();
  useEffect(() => {
    const root = document.getElementById("main");
    if (!root) return;
    const run = () => {
      const paginated = Boolean(root.querySelector(".pagination"));
      root.querySelectorAll<HTMLTableElement>("table.data-table").forEach((table) => enhance(table, !paginated));
    };
    run();
    const observer = new MutationObserver(() => run());
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname]);
  return null;
}
