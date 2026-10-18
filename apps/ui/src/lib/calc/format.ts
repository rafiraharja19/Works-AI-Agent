/** Format dan parse angka untuk rumus interaktif (desimal koma, gaya id-ID). Aturan format SAMA dengan `calc_tool.format_number` di backend. */

/** Satuan mata uang: ditampilkan di DEPAN angka ("Rp 1.234.567"). Sama dengan `CURRENCY_PREFIX_UNITS` di backend. */
export const CURRENCY_PREFIX_UNITS: ReadonlySet<string> = new Set(["Rp", "IDR", "USD", "EUR", "SGD", "MYR", "GBP", "JPY", "AUD"]);

const MIN_SIGNIFICANT = 6;
const MIN_DECIMALS_FOR_LARGE = 2;

/**
 * Tampilan angka: minimal 6 angka penting dan 2 desimal (bagian bulat TIDAK pernah dibulatkan, jadi uang tetap utuh),
 * pemisah ribuan titik, koma desimal, nol di belakang dibuang; notasi ilmiah hanya di luar [1e-4, 1e15).
 */
export function formatCalcNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  if (value === 0) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e15 || abs < 1e-4) {
    const [mantissa, exponent] = value.toExponential(MIN_SIGNIFICANT - 1).split("e");
    const trimmed = Number(mantissa).toString().replace(".", ",");
    return `${trimmed} × 10^${Number(exponent)}`;
  }
  const decimals =
    abs >= 1
      ? Math.max(MIN_DECIMALS_FOR_LARGE, MIN_SIGNIFICANT - String(Math.trunc(abs)).length)
      : -Math.floor(Math.log10(abs)) - 1 + MIN_SIGNIFICANT;
  const [integer, fraction = ""] = abs.toFixed(decimals).split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const trimmedFraction = fraction.replace(/0+$/, "");
  const body = trimmedFraction ? `${grouped},${trimmedFraction}` : grouped;
  return value < 0 && /[1-9]/.test(body) ? `-${body}` : body;
}

/** Angka + satuan: mata uang di depan ("Rp 1.234"), satuan lain di belakang ("9 J"). */
export function formatWithUnit(value: number, unit: string | null | undefined): string {
  const number = formatCalcNumber(value);
  if (!unit) return number;
  return CURRENCY_PREFIX_UNITS.has(unit) ? `${unit} ${number}` : `${number} ${unit}`;
}

/** Saring ketikan kolom isian rumus: angka 0-9, satu titik desimal, dan tanda minus hanya di depan. */
export function sanitizeCalcInput(text: string): string {
  const negative = text.trimStart().startsWith("-");
  const digitsAndDots = text.replace(/[^0-9.]/g, "");
  const firstDot = digitsAndDots.indexOf(".");
  const body =
    firstDot < 0
      ? digitsAndDots
      : digitsAndDots.slice(0, firstDot + 1) + digitsAndDots.slice(firstDot + 1).replace(/\./g, "");
  return negative ? `-${body}` : body;
}

/** Ketikan yang belum berupa angka lengkap ("", "-", ".", "-."): tidak ditandai salah saat sedang mengetik. */
export function isIncompleteCalcInput(text: string): boolean {
  return /^-?\.?$/.test(text.trim());
}

/**
 * Angka ketikan pengguna → number, atau null bila bukan angka.
 * "1,5" dan "1.5" desimal; "1.234,5" ribuan titik + desimal koma; "1.234" dibaca 1,234 (ambigu → desimal).
 */
export function parseCalcInput(text: string): number | null {
  const compact = text.trim().replace(/\s+/g, "");
  if (!compact) return null;
  let normalized = compact;
  if (compact.includes(",") && compact.includes(".")) {
    normalized = compact.replace(/\./g, "").replace(",", ".");
  } else if (compact.includes(",")) {
    normalized = compact.replace(",", ".");
  }
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}
