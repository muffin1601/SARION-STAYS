/**
 * Identity documents are kept only as their last four characters (UIDAI guidance for Aadhaar; applied to every
 * document type). That is enough to recognise a returning guest without storing a usable document number.
 */
export function maskIdNumber(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text) return null;
  if (/^X[X\s-]*[A-Z0-9]{4}$/i.test(text)) return text.toUpperCase(); // Already masked.
  const characters = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (characters.length <= 4) return characters || null;
  const last = characters.slice(-4);
  return /^\d{12}$/.test(characters) ? `XXXX XXXX ${last}` : `XXXX${last}`;
}
