/**
 * Teks polos untuk Salin, Bacakan (TTS), dan ekspor: blok ```calc dibuang, `[[val:id|nilai]]` menjadi angka (nilai awal model,
 * sama dengan yang tampil di layar), `[[calc:id]]` menjadi rumus `$$...$$` (atau dibuang untuk TTS). Murni dan idempoten.
 */

import { compileModel, defaultInputs, evaluateModel } from "./engine.ts";
import { formatWithUnit } from "./format.ts";
import { parseCalcModel, resolveValueId, stripCalcFence, VAL_TOKEN_RE, CALC_TOKEN_RE } from "./parse.ts";
import { hasCalcMarkup, unwrapMathAroundCalcTokens } from "./tokens.ts";
import type { CalcModel } from "./types.ts";

const UNCLOSED_FENCE = /```calc[ \t]*\n[\s\S]*$/;

export type PlainCalcOptions = {
  /** "latex": ganti token rumus dengan `$$...$$`; "omit": buang (mis. untuk dibacakan). */
  equations?: "latex" | "omit";
};

function latexWithSymbols(latex: string, model: CalcModel): string {
  const symbols = new Map(model.variables.map((variable) => [variable.id, variable.symbol]));
  return latex.replace(/@\{([a-z][a-z0-9_]{0,23})\}/g, (_, id: string) => symbols.get(id) ?? id);
}

export function plainCalcText(text: string, options: PlainCalcOptions = {}): string {
  if (!hasCalcMarkup(text)) return text;
  const parsed = parseCalcModel(text);
  const model = parsed?.ok ? parsed.model : null;
  const compiled = model ? compileModel(model) : null;
  const ready = compiled?.ok ? compiled.compiled : null;
  const results = ready ? evaluateModel(ready, defaultInputs(ready.model)) : null;
  const equations = new Map(model?.equations.map((equation) => [equation.id, equation]) ?? []);
  const equationMode = options.equations ?? "latex";

  const withoutFence = unwrapMathAroundCalcTokens(stripCalcFence(text)).replace(UNCLOSED_FENCE, "");
  return withoutFence
    .replace(CALC_TOKEN_RE, (_, ids: string) => {
      if (equationMode !== "latex" || !model) return "";
      // Token grup [[calc:e1,e2]]: satu blok rumus per persamaan, berurutan.
      return ids
        .split(",")
        .map((id) => equations.get(id.trim()))
        .flatMap((equation) => (equation ? [`\n\n$$${latexWithSymbols(equation.latex, model)}$$\n\n`] : []))
        .join("");
    })
    .replace(VAL_TOKEN_RE, (_, id: string, fallback?: string) => {
      const resolvedId = resolveValueId(model, id);
      const variable = model?.variables.find((item) => item.id === resolvedId);
      const result = results?.[resolvedId];
      if (variable && result?.status === "ok" && result.display !== null)
        return formatWithUnit(result.display, variable.unit);
      return fallback ?? "";
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
