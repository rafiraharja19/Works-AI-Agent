/**
 * Baris substitusi angka hidup (Calc v2, Gerbang 3): dari `latex` persamaan (bagian kanan setelah "=") dan nilai terkini,
 * susun "= rumus dengan angka = hasil satuan" sebagai LaTeX. Murni; selalu mengikuti masukan pengguna sehingga tidak ada
 * angka basi seperti pada baris substitusi yang ditulis model di prosa.
 */

import { CURRENCY_PREFIX_UNITS, formatCalcNumber } from "./format.ts";
import type { CalcEquation, CalcInputs, CalcModel, CalcResults } from "./types.ts";

const MARKER = /@\{([a-z][a-z0-9_]{0,23})\}/g;

/** Angka tampilan (id-ID) → LaTeX: pemisah ribuan `\,`, koma desimal `{,}`, notasi ilmiah `\times 10^{n}`. */
export function latexNumber(value: number): string {
  const [mantissa, exponent] = formatCalcNumber(value).split(" × 10^");
  const [integer, fraction] = mantissa.split(",");
  const base = integer.replace(/\./g, "\\,") + (fraction === undefined ? "" : `{,}${fraction}`);
  return exponent === undefined ? base : `${base} \\times 10^{${exponent}}`;
}

/** Teks satuan aman untuk `\text{}`. */
function latexText(text: string): string {
  return text.replace(/[\\{}#$%&_^~]/g, (char) => (char === "\\" ? "\\textbackslash{}" : `\\${char}`));
}

function withUnit(value: number, unit: string | null | undefined): string {
  const number = latexNumber(value);
  if (!unit) return number;
  return CURRENCY_PREFIX_UNITS.has(unit) ? `\\text{${latexText(unit)}}\\,${number}` : `${number}\\,\\text{${latexText(unit)}}`;
}

/**
 * LaTeX baris substitusi untuk satu persamaan, atau null bila tidak berlaku (tanpa "=", sisi kiri bukan variabel hasil,
 * atau sisi kanan tanpa variabel masukan).
 */
export function substitutionLatex(
  equation: CalcEquation,
  model: CalcModel,
  inputs: CalcInputs,
  results: CalcResults,
): string | null {
  const split = equation.latex.indexOf("=");
  if (split < 0) return null;
  const left = equation.latex.slice(0, split);
  const right = equation.latex.slice(split + 1);
  if (!left.includes(`@{${equation.target}}`)) return null;
  const used = [...right.matchAll(MARKER)].map((match) => match[1]).filter((id) => id !== equation.target);
  if (used.length === 0) return null;

  const variables = new Map(model.variables.map((variable) => [variable.id, variable]));
  const substituted = right.replace(MARKER, (_, id: string) => {
    const variable = variables.get(id);
    const result = results[id];
    if (!variable || variable.values || result?.status !== "ok" || result.display === null) return variable?.symbol ?? id;
    return result.display < 0 ? `{\\left(${latexNumber(result.display)}\\right)}` : `{${latexNumber(result.display)}}`;
  });
  const target = variables.get(equation.target);
  const answer = results[equation.target];
  const final =
    answer?.status === "ok" && answer.display !== null
      ? withUnit(answer.display, inputs[equation.target]?.unit ?? target?.unit ?? null)
      : "\\text{—}";
  return `\\;=\\;${substituted.trim()}\\;=\\;${final}`;
}
