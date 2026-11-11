/** Hitung warna untuk tema kode: parsing hex, kontras WCAG, campuran. Murni, tanpa DOM. */

export type Rgb = [number, number, number];

/** "#rgb", "#rgba", "#rrggbb", "#rrggbbaa" (alfa dibuang) -> RGB; selain itu null. */
export function parseHex(value: string | undefined): Rgb | null {
  if (!value) return null;
  const m = /^#([0-9a-f]{3,8})$/i.exec(value.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
  if (h.length !== 6 && h.length !== 8) return null;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

export function toHex([r, g, b]: Rgb): string {
  return "#" + [r, g, b].map((n) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0")).join("");
}

function luminance([r, g, b]: Rgb): number {
  const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Rasio kontras WCAG 2.x (1..21). */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Campur `a` ke arah `b` sebesar t (0..1). */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Rgb;
}

/** Geser `color` ke arah hitam/putih (yang lebih kontras dengan `bg`) sampai kontrasnya ≥ min. Warna tetap bila sudah cukup. */
export function ensureContrast(color: Rgb, bg: Rgb, min: number): Rgb {
  if (contrast(color, bg) >= min) return color;
  const target: Rgb = luminance(bg) > 0.5 ? [0, 0, 0] : [255, 255, 255];
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = mix(color, target, t).map(Math.round) as Rgb; // dibulatkan dulu: yang diuji = yang ditampilkan
    if (contrast(c, bg) >= min) return c;
  }
  return target;
}
