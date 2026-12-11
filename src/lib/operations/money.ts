/** Money is held as integer minor units (paise/cents) for arithmetic. */
export type DecimalLike = { toString(): string } | string | number | null | undefined;

export function toMinor(value: DecimalLike) {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = Number(typeof value === "number" ? value : value.toString());
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100);
}

export const fromMinor = (minor: number) => minor / 100;

/** Decimal string with two places, safe for a Prisma Decimal column. */
export const minorToDecimalString = (minor: number) => (minor / 100).toFixed(2);

export function formatMoney(minor: number, currency = "INR", locale = "en-IN") {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: 2 }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

export type LedgerEntry = { kind: "PAYMENT" | "REFUND"; status: "RECORDED" | "VOID"; amount: DecimalLike };

/** Net collected = recorded payments − recorded refunds. Voided rows are ignored. */
export function netCollectedMinor(entries: LedgerEntry[]) {
  return entries.reduce((sum, entry) => {
    if (entry.status !== "RECORDED") return sum;
    const amount = toMinor(entry.amount);
    return entry.kind === "REFUND" ? sum - amount : sum + amount;
  }, 0);
}

export function balanceMinor(totalAmount: DecimalLike, entries: LedgerEntry[]) {
  return toMinor(totalAmount) - netCollectedMinor(entries);
}
