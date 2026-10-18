/** Membaca angka yang tampil dalam sel artefak, termasuk format Indonesia. */
export function parseNumericCell(raw: string | number): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  const cleaned = raw
    .trim()
    .replace(/^(Rp|IDR|US\$|\$)\s*/i, "")
    .replace(/\s*(GB|MB|TB|KB|kg|gr|cm|km|jam|menit|%)$/i, "")
    .replace(/\./g, "")
    .replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}
