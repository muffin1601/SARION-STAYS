import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/guests" }));

import { DialogHost, askConfirm, askText, showCopyValue } from "@/components/ui/dialogs";
import { TableEnhancer } from "@/components/ui/table-enhancer";
import { isPathDisabled } from "@/config/features";

afterEach(cleanup);

describe("in-app dialogs", () => {
  it("resolves true on confirm and false on cancel", async () => {
    render(<DialogHost />);
    let pending!: Promise<boolean>;
    act(() => { pending = askConfirm({ title: "Archive Villa?", message: "Records are kept.", confirmLabel: "Archive", danger: true }); });
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("Archive Villa?");
    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    await expect(pending).resolves.toBe(true);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    act(() => { pending = askConfirm({ title: "Remove image?" }); });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await expect(pending).resolves.toBe(false);
  });

  it("closes with Escape as a cancel", async () => {
    render(<DialogHost />);
    let pending!: Promise<boolean>;
    act(() => { pending = askConfirm({ title: "Retire feed?" }); });
    await screen.findByRole("alertdialog");
    fireEvent.keyDown(window, { key: "Escape" });
    await expect(pending).resolves.toBe(false);
  });

  it("requires text when required and returns the trimmed value", async () => {
    render(<DialogHost />);
    let pending!: Promise<string | null>;
    act(() => { pending = askText({ title: "Void this entry?", label: "Reason", required: true, confirmLabel: "Void entry" }); });
    const submit = await screen.findByRole("button", { name: "Void entry" });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Reason/), { target: { value: "  Recorded twice " } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await expect(pending).resolves.toBe("Recorded twice");
  });

  it("returns an empty string for an optional note left blank, null when cancelled", async () => {
    render(<DialogHost />);
    let pending!: Promise<string | null>;
    act(() => { pending = askText({ title: "Complete task", confirmLabel: "Mark complete" }); });
    fireEvent.click(await screen.findByRole("button", { name: "Mark complete" }));
    await expect(pending).resolves.toBe("");
    act(() => { pending = askText({ title: "Complete task" }); });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await expect(pending).resolves.toBeNull();
  });

  it("shows a copyable value", async () => {
    render(<DialogHost />);
    let pending!: Promise<void>;
    act(() => { pending = showCopyValue({ title: "Calendar export link", value: "https://example.test/x.ics" }); });
    expect(await screen.findByLabelText("Link")).toHaveValue("https://example.test/x.ics");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await expect(pending).resolves.toBeUndefined();
  });
});

const table = (withPagination: boolean) => <main id="main">
  <table className="data-table"><thead><tr><th>Guest</th><th className="num">Total</th></tr></thead>
    <tbody><tr><td>Zara</td><td className="num">₹1,200</td></tr><tr><td>Amit</td><td className="num">₹90</td></tr><tr><td>Meera</td><td className="num">₹15,000</td></tr></tbody></table>
  {withPagination ? <nav className="pagination" /> : null}
</main>;
const column = (index: number) => Array.from(document.querySelectorAll("tbody tr")).map((row) => row.children[index].textContent);

describe("table enhancer", () => {
  it("labels cells for mobile cards and sorts text and numbers", () => {
    render(<>{table(false)}<TableEnhancer /></>);
    expect(document.querySelector("tbody td:nth-child(2)")).toHaveAttribute("data-label", "Total");
    fireEvent.click(screen.getByText("Guest"));
    expect(column(0)).toEqual(["Amit", "Meera", "Zara"]);
    expect(screen.getByText("Guest")).toHaveAttribute("aria-sort", "ascending");
    fireEvent.click(screen.getByText("Total"));
    expect(column(1)).toEqual(["₹90", "₹1,200", "₹15,000"]);
    fireEvent.keyDown(screen.getByText("Total"), { key: "Enter" });
    expect(column(1)).toEqual(["₹15,000", "₹1,200", "₹90"]);
  });

  it("does not offer sorting on paginated tables", () => {
    render(<>{table(true)}<TableEnhancer /></>);
    expect(screen.getByText("Guest")).not.toHaveClass("sortable");
    expect(document.querySelector("tbody td:nth-child(2)")).toHaveAttribute("data-label", "Total");
  });
});

describe("switched-off sections", () => {
  it("blocks pages and APIs of disabled sections only", () => {
    expect(isPathDisabled("/enquiries")).toBe(true);
    expect(isPathDisabled("/reports")).toBe(true);
    expect(isPathDisabled("/api/reports/export")).toBe(true);
    expect(isPathDisabled("/payments")).toBe(false);
    expect(isPathDisabled("/reservations/new")).toBe(false);
    expect(isPathDisabled("/housekeeping")).toBe(false);
    expect(isPathDisabled("/guests")).toBe(false);
    expect(isPathDisabled("/api/guests/export")).toBe(false);
    expect(isPathDisabled("/api/calendar/export/abc")).toBe(false);
    expect(isPathDisabled("/staffing")).toBe(false);
  });
});
