/** Rincian audit sebagai daftar bidang (L4.7b): "kunci: nilai"; nilai panjang/bertingkat tampil sebagai kode ringkas, bukan JSON mentah. */
export function auditFields(detail: string | null): Array<{ key: string; value: string; block: boolean }> | null {
  if (!detail) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(detail);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  return Object.entries(parsed as Record<string, unknown>).map(([key, raw]) => {
    const nested = raw !== null && typeof raw === "object";
    const value = nested ? JSON.stringify(raw, null, 2) : String(raw);
    return { key: key.replace(/_/g, " "), value, block: nested || value.includes("\n") || value.length > 120 };
  });
}
