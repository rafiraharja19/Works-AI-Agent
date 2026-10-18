/**
 * Transformasi teks jawaban untuk rumus interaktif (Phase 309): blok ```calc tidak pernah tampil, `[[calc:id]]` menjadi
 * fence `calc-equation` (dirender `InteractiveEquation`), dan `[[val:id]]` menjadi tautan `#calc-val-id` (dirender `BoundValue`).
 * Murni dan idempoten; dipanggil sebelum pipeline markdown lain.
 */

import { stripCalcFence } from "./parse.ts";

/**
 * ready = model valid ada; pending = jawaban masih mengalir (model biasanya muncul di akhir); unavailable = tidak ada
 * model valid, sehingga token dibuang dan teks tetap terbaca tanpa rumus interaktif.
 */
export type CalcStatus = "ready" | "pending" | "unavailable";

export const CALC_EQUATION_LANGUAGE = "calc-equation";
export const CALC_VALUE_HREF_PREFIX = "#calc-val-";

const CALC_TOKEN = /\[\[calc:([A-Za-z0-9_]+(?:\s*,\s*[A-Za-z0-9_]+)*)\]\]/g; // satu id atau daftar id (kartu solusi bertahap)
const VAL_TOKEN = /\[\[val:([A-Za-z0-9_]+)(?:\|([^\][\n|]{0,40}))?\]\]/g; // |teks cadangan opsional
const UNCLOSED_FENCE = /```calc[ \t]*\n[\s\S]*$/;
const PARTIAL_TOKEN = /\[\[[^\]\n]{0,60}\]?$/;

export function hasCalcMarkup(text: string): boolean {
  return text.includes("[[calc:") || text.includes("[[val:") || text.includes("```calc");
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * `[[val:id]]` sudah tampil dengan satuannya, tetapi model sering menulis satuan lagi setelah token ("[[val:ek]] J" → "9 J J").
 * Satuan yang persis mengikuti token (satuan dasar atau alternatif variabel itu) dibuang dari teks.
 */
function dropDuplicatedUnits(text: string, unitsByVariable: Record<string, string[]>): string {
  let result = text;
  for (const [id, units] of Object.entries(unitsByVariable)) {
    for (const unit of [...units].sort((a, b) => b.length - a.length)) {
      if (!unit) continue;
      const pattern = new RegExp(
        `(\\[\\[val:${escapeRegExp(id)}(?:\\|[^\\]\\[\\n|]{0,40})?\\]\\])[ \\u00a0]?${escapeRegExp(unit)}(?![\\p{L}\\p{N}_])`,
        "gu",
      );
      result = result.replace(pattern, "$1");
    }
  }
  return result;
}

const MATH_SPAN = /\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g;
const WRAPPED_CALC_TOKEN = /\${1,2}\s*(\[\[calc:[A-Za-z0-9_]+(?:\s*,\s*[A-Za-z0-9_]+)*\]\])\s*\${1,2}/g;

/** Model kadang membungkus token rumus dengan $$...$$ (rumusnya sudah ditampilkan komponen sendiri): buang pembungkusnya. */
export function unwrapMathAroundCalcTokens(text: string): string {
  return text.replace(WRAPPED_CALC_TOKEN, "$1");
}

/** Token nilai di dalam rumus `$...$` tidak bisa menjadi tautan interaktif: pakai teks cadangannya (atau tanda tanya). */
function flattenValueTokensInMath(text: string): string {
  return text.replace(MATH_SPAN, (span) => span.replace(VAL_TOKEN, (_, _id: string, fallback?: string) => fallback?.trim() || "?"));
}

export function transformCalcText(
  text: string,
  status: CalcStatus,
  unitsByVariable: Record<string, string[]> = {},
): string {
  if (!hasCalcMarkup(text) && !(status === "pending" && PARTIAL_TOKEN.test(text))) return text;
  let result = dropDuplicatedUnits(
    flattenValueTokensInMath(unwrapMathAroundCalcTokens(stripCalcFence(text))),
    unitsByVariable,
  );
  // Blok yang belum tertutup (sedang di-stream) tidak boleh tampil sebagai JSON mentah.
  result = result.replace(UNCLOSED_FENCE, "");
  if (status === "pending") result = result.replace(PARTIAL_TOKEN, "");
  if (status === "unavailable") {
    // Angka tidak boleh hilang saat rumus interaktif tak tersedia: token membawa teks cadangan setelah "|".
    return result
      .replace(CALC_TOKEN, "")
      .replace(VAL_TOKEN, (_, _id: string, fallback?: string) => fallback ?? "")
      .replace(/\n{3,}/g, "\n\n");
  }
  // Model kecil kadang menulis token yang sama dua kali (ringkasan lalu rincian): persamaan yang sudah punya kartu di teks ini tidak
  // digambar lagi; token yang sebagian baru hanya menampilkan persamaan yang belum muncul.
  const rendered = new Set<string>();
  return result
    .replace(CALC_TOKEN, (_, ids: string) => {
      const fresh = ids
        .replace(/\s+/g, "")
        .split(",")
        .filter((id) => !rendered.has(id));
      fresh.forEach((id) => rendered.add(id));
      return fresh.length === 0 ? "" : `\n\n\`\`\`${CALC_EQUATION_LANGUAGE}\n${fresh.join(",")}\n\`\`\`\n\n`;
    })
    .replace(VAL_TOKEN, (_, id: string, fallback?: string) => `[${fallback?.trim() || "…"}](${CALC_VALUE_HREF_PREFIX}${id})`);
}

/** id variabel dari href tautan nilai terikat, atau null bila bukan tautan `#calc-val-*`. */
export function valueIdFromHref(href: string | undefined): string | null {
  if (!href?.startsWith(CALC_VALUE_HREF_PREFIX)) return null;
  const id = href.slice(CALC_VALUE_HREF_PREFIX.length);
  return /^[A-Za-z0-9_]+$/.test(id) ? id : null;
}

/** id variabel → semua simbol satuannya (dasar + alternatif), untuk membuang satuan ganda setelah token nilai. */
export function unitsByVariable(
  model: { variables: Array<{ id: string; unit: string | null; units: Array<{ symbol: string }> }> } | null,
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const variable of model?.variables ?? []) {
    const units = [variable.unit, ...variable.units.map((unit) => unit.symbol)].filter((unit): unit is string => !!unit);
    if (units.length > 0) result[variable.id] = units;
  }
  return result;
}
