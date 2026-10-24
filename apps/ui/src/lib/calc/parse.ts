/**
 * Ekstraksi + validasi model kalkulasi dari teks jawaban. Aturannya SAMA dengan `Backend/ai/calc_model.py` (lapis kedua):
 * streaming tidak bisa ditulis ulang backend, jadi klien yang memutuskan memakai model atau jatuh ke rumus statis.
 */

import { compileSafeExpression } from "../safe-math.ts";
import { CALC_COMPILE_OPTIONS, CALC_FUNCTIONS } from "./functions.ts";
import type { CalcEquation, CalcModel, CalcScenario, CalcUnit, CalcVariable } from "./types.ts";

// Batas SAMA dengan Backend/ai/calc_model.py (Calc v2: 24 variabel, 16 persamaan, 400 karakter ekspresi).
const MAX_VARIABLES = 24;
const MAX_EQUATIONS = 16;
export const MAX_EXPR_CHARS = 400;
const MAX_UNITS = 6;
const MAX_SERIES = 30; // sama dengan calc_model.MAX_SERIES
const MAX_MATRIX_SIDE = 4; // sama dengan calc_model.MAX_MATRIX_SIDE
const MAX_SCENARIOS = 4; // sama dengan calc_model.MAX_SCENARIOS
const MAX_SCENARIO_CHANGES = 12;
const MAX_SCENARIO_LABEL = 40;
const MAX_LATEX = 300;
const MAX_LABEL = 60;
const MAX_FENCE = 16000;

const ID_RE = /^[a-z][a-z0-9_]{0,23}$/;
const UNIT_RE = /^[^\\`$<>\n]{1,16}$/;
const FENCE_RE = /```calc[ \t]*\n([\s\S]*?)\n?```/;
const FENCE_GLOBAL_RE = /```calc[ \t]*\n[\s\S]*?\n?```[ \t]*\n?/g;
const VAR_REF_RE = /@\{([a-z][a-z0-9_]{0,23})\}/g;
const FORBIDDEN_LATEX_RE =
  /\\(?:href|url|input|include|includegraphics|html\w*|def|edef|gdef|xdef|let|newcommand|renewcommand|providecommand|read|write|csname|expandafter|catcode)\b/i;
// Nama yang tidak boleh menjadi id variabel: fungsi/konstanta whitelist safe-math.
const RESERVED_IDS = new Set([
  "sin", "cos", "tan", "asin", "acos", "atan", "atan2", "sqrt", "abs", "exp", "log", "log10", "log2",
  "pow", "min", "max", "floor", "ceil", "round", "sign", "sinh", "cosh", "tanh", "pi", "e", "tau",
]);
const IDENTIFIER_RE = /[a-zA-Z_][a-zA-Z0-9_]*/g;

// [[calc:e1]] atau token grup [[calc:e1,e2,e3]] (satu kartu solusi bertahap)
export const CALC_TOKEN_RE = /\[\[calc:([A-Za-z0-9_]+(?:\s*,\s*[A-Za-z0-9_]+)*)\]\]/g;
export const VAL_TOKEN_RE = /\[\[val:([A-Za-z0-9_]+)(?:\|([^\][\n|]{0,40}))?\]\]/g; // |teks cadangan opsional

export type CalcParseResult =
  | { ok: true; model: CalcModel }
  | { ok: false; reason: string };

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function cleanText(value: unknown, limit: number): string {
  return String(value ?? "").split(/\s+/).filter(Boolean).join(" ").replaceAll("`", "'").slice(0, limit);
}

function parseUnits(raw: unknown): CalcUnit[] | string {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_UNITS) return "units is invalid";
  const units: CalcUnit[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return "unit is invalid";
    const { symbol, factor, offset } = item as Record<string, unknown>;
    if (typeof symbol !== "string" || !UNIT_RE.test(symbol)) return "unit symbol is invalid";
    const f = finite(factor);
    const o = offset === undefined ? 0 : finite(offset);
    if (f === null || f <= 0 || o === null) return "unit factor/offset is invalid";
    units.push({ symbol, factor: f, offset: o });
  }
  return units;
}

/**
 * Model sering meng-escape backslash dua kali (JSON di dalam JSON): "\\frac", "\\circ". Dua backslash diikuti huruf
 * dijadikan satu (perintah LaTeX); "\\" pemecah baris (diikuti spasi/akhir) tidak disentuh.
 */
export function normalizeLatex(latex: string): string {
  return latex.replace(/\\\\(?=[A-Za-z,;:!])/g, "\\");
}

function parseSeries(raw: unknown): number[] | string | null {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_SERIES) return `values must be an array of 1..${MAX_SERIES} numbers`;
  const numbers: number[] = [];
  for (const item of raw) {
    const number = finite(item);
    if (number === null) return "values may only contain numbers";
    numbers.push(number);
  }
  return numbers;
}

function parseShape(raw: unknown, series: number[] | null): [number, number] | string | null {
  if (raw === undefined || raw === null) return null;
  if (!series) return "shape butuh values";
  const valid =
    Array.isArray(raw) &&
    raw.length === 2 &&
    raw.every((side) => typeof side === "number" && Number.isInteger(side) && side >= 1 && side <= MAX_MATRIX_SIDE);
  if (!valid) return `shape must be [rows, columns] with sides of 1..${MAX_MATRIX_SIDE}`;
  const [rows, cols] = raw as [number, number];
  return rows * cols === series.length ? [rows, cols] : "the number of values must equal rows * columns";
}

function hasCycle(depends: Map<string, Set<string>>): boolean {
  const state = new Map<string, 1 | 2>();
  const visit = (node: string): boolean => {
    if (state.get(node) === 1) return true;
    if (state.get(node) === 2) return false;
    state.set(node, 1);
    for (const child of depends.get(node) ?? []) {
      if (depends.has(child) && visit(child)) return true;
    }
    state.set(node, 2);
    return false;
  };
  return [...depends.keys()].some(visit);
}

/** Validasi + normalisasi objek hasil JSON.parse. Nilai awal variabel target dibuang (dihitung klien). */
export function validateCalcModel(data: unknown): CalcParseResult {
  if (!data || typeof data !== "object") return { ok: false, reason: "model is not an object" };
  const { variables: rawVariables, equations: rawEquations } = data as Record<string, unknown>;
  if (!Array.isArray(rawVariables) || rawVariables.length < 1 || rawVariables.length > MAX_VARIABLES)
    return { ok: false, reason: "variables is invalid" };
  if (!Array.isArray(rawEquations) || rawEquations.length < 1 || rawEquations.length > MAX_EQUATIONS)
    return { ok: false, reason: "equations is invalid" };

  const variables = new Map<string, CalcVariable>();
  for (const item of rawVariables) {
    if (!item || typeof item !== "object") return { ok: false, reason: "variable is not an object" };
    const raw = item as Record<string, unknown>;
    const id = raw.id;
    if (typeof id !== "string" || !ID_RE.test(id) || RESERVED_IDS.has(id) || variables.has(id))
      return { ok: false, reason: `variable id is invalid or duplicated: ${String(id)}` };
    const value = raw.value === null || raw.value === undefined ? null : finite(raw.value);
    if (raw.value !== null && raw.value !== undefined && value === null)
      return { ok: false, reason: `value of variable ${id} is not a number` };
    // Model sering mengirim "" untuk besaran tanpa satuan: samakan dengan tanpa satuan (paritas calc_model.py).
    const unit = raw.unit === null || raw.unit === undefined || (typeof raw.unit === "string" && !raw.unit.trim()) ? null : raw.unit;
    if (unit !== null && (typeof unit !== "string" || !UNIT_RE.test(unit)))
      return { ok: false, reason: `unit of variable ${id} is invalid` };
    const units = parseUnits(raw.units);
    if (typeof units === "string") return { ok: false, reason: `${id}: ${units}` };
    const symbol = cleanText(raw.symbol ?? id, 40);
    if (FORBIDDEN_LATEX_RE.test(symbol)) return { ok: false, reason: `symbol of variable ${id} is unsafe` };
    const series = parseSeries(raw.values);
    if (typeof series === "string") return { ok: false, reason: `${id}: ${series}` };
    const shape = parseShape(raw.shape, series);
    if (typeof shape === "string") return { ok: false, reason: `${id}: ${shape}` };
    variables.set(id, {
      id,
      symbol,
      label: cleanText(raw.label, MAX_LABEL),
      value: series ? null : value,
      unit,
      units,
      ...(series ? { values: series } : {}),
      ...(series && shape ? { shape } : {}),
    });
  }

  const ids = [...variables.keys()];
  const equations: CalcEquation[] = [];
  const targets = new Set<string>();
  const equationIds = new Set<string>();
  const depends = new Map<string, Set<string>>();
  for (const item of rawEquations) {
    if (!item || typeof item !== "object") return { ok: false, reason: "equation is not an object" };
    const { id, target, expr, latex } = item as Record<string, unknown>;
    if (typeof id !== "string" || !ID_RE.test(id) || equationIds.has(id))
      return { ok: false, reason: `equation id is invalid or duplicated: ${String(id)}` };
    if (typeof target !== "string" || !variables.has(target) || targets.has(target))
      return { ok: false, reason: `target of equation ${id} is unknown or duplicated` };
    if (variables.get(target)?.values) return { ok: false, reason: `target of equation ${id} is a series; the result must be one number` };
    if (typeof expr !== "string") return { ok: false, reason: `expr of equation ${id} is not text` };
    const compiled = compileSafeExpression(expr, ids, MAX_EXPR_CHARS, CALC_FUNCTIONS, CALC_COMPILE_OPTIONS);
    if (!compiled.ok) return { ok: false, reason: `expr of equation ${id}: ${compiled.reason}` };
    const used = new Set((expr.match(IDENTIFIER_RE) ?? []).filter((name) => variables.has(name)));
    if (used.has(target)) return { ok: false, reason: `equation ${id} uses its own target` };
    if (typeof latex !== "string" || !latex.trim() || latex.length > MAX_LATEX)
      return { ok: false, reason: `latex of equation ${id} is invalid` };
    if (FORBIDDEN_LATEX_RE.test(latex)) return { ok: false, reason: `latex of equation ${id} contains a forbidden command` };
    for (const match of latex.matchAll(VAR_REF_RE)) {
      if (!variables.has(match[1])) return { ok: false, reason: `latex of equation ${id} refers to an unknown variable` };
    }
    targets.add(target);
    equationIds.add(id);
    depends.set(target, used);
    equations.push({ id, target, expr: expr.trim(), latex: normalizeLatex(latex.trim()) });
  }
  if (hasCycle(depends)) return { ok: false, reason: "circular equation dependency" };

  // Skenario hanya pelengkap (sama dengan backend): bentuk yang salah dibuang, bukan menggagalkan model.
  const parsedScenarios = parseScenarios((data as Record<string, unknown>).scenarios, variables, targets);
  const scenarios = typeof parsedScenarios === "string" ? [] : parsedScenarios;

  const aliases = parseAliases((data as Record<string, unknown>).aliases, variables);

  for (const target of targets) variables.get(target)!.value = null;
  return {
    ok: true,
    model: {
      variables: [...variables.values()],
      equations,
      ...(scenarios.length > 0 ? { scenarios } : {}),
      ...(Object.keys(aliases).length > 0 ? { aliases } : {}),
    },
  };
}

const ALIAS_ID_RE = /^[A-Za-z0-9_]{1,40}$/;
const MAX_ALIASES = 24;

/** Alias id token → variabel (aturan SAMA dengan `calc_model._validate_aliases`); entri tidak valid dibuang. */
function parseAliases(raw: unknown, variables: Map<string, CalcVariable>): Record<string, string> {
  const aliases: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return aliases;
  for (const [key, target] of Object.entries(raw as Record<string, unknown>)) {
    if (Object.keys(aliases).length >= MAX_ALIASES) break;
    if (ALIAS_ID_RE.test(key) && !variables.has(key) && typeof target === "string" && variables.has(target)) aliases[key] = target;
  }
  return aliases;
}

/** id variabel sebenarnya untuk id token nilai (menyelesaikan alias; id yang tidak dikenal dikembalikan apa adanya). */
export function resolveValueId(model: CalcModel | null | undefined, id: string): string {
  return model?.aliases?.[id] ?? id;
}

/** Skenario opsional; aturan SAMA dengan `calc_model._validate_scenarios`. Mengembalikan daftar atau teks alasan. */
function parseScenarios(raw: unknown, variables: Map<string, CalcVariable>, targets: Set<string>): CalcScenario[] | string {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_SCENARIOS) return `scenarios must be an array of 0..${MAX_SCENARIOS} objects`;
  const scenarios: CalcScenario[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== "object") return "scenario is not an object";
    const { id, label, changes: rawChanges } = item as Record<string, unknown>;
    if (typeof id !== "string" || !ID_RE.test(id) || seen.has(id)) return `scenario id is invalid or duplicated: ${String(id)}`;
    if (!Array.isArray(rawChanges) || rawChanges.length < 1 || rawChanges.length > MAX_SCENARIO_CHANGES)
      return `changes of scenario ${id} is invalid`;
    const changes: CalcScenario["changes"] = [];
    for (const change of rawChanges) {
      const entry = change && typeof change === "object" ? (change as Record<string, unknown>) : {};
      const variable = typeof entry.id === "string" ? variables.get(entry.id) : undefined;
      const value = finite(entry.value);
      if (!variable || targets.has(variable.id) || variable.values) return `scenario ${id}: the variable is not a scalar input`;
      if (value === null) return `scenario ${id}: value of ${variable.id} is not a number`;
      if (changes.some((existing) => existing.id === variable.id)) return `scenario ${id}: variable ${variable.id} is duplicated`;
      changes.push({ id: variable.id, value });
    }
    seen.add(id);
    scenarios.push({ id, label: cleanText(label, MAX_SCENARIO_LABEL) || id, changes });
  }
  return scenarios;
}

/**
 * Isi blok ```calc yang dipakai, atau null. Bila ada lebih dari satu blok (mis. blok rusak yang ditulis model, lalu blok hasil
 * perbaikan otomatis server di akhir jawaban), yang dipakai adalah blok VALID pertama; tanpa itu, blok pertama.
 */
export function extractCalcFence(markdown: string): string | null {
  const fences = [...markdown.matchAll(new RegExp(FENCE_RE.source, "g"))].map((match) => match[1]);
  if (fences.length <= 1) return fences[0] ?? null;
  const valid = fences.find((fence) => {
    if (fence.length > MAX_FENCE) return false;
    try {
      return validateCalcModel(JSON.parse(fence)).ok;
    } catch {
      return false;
    }
  });
  return valid ?? fences[0];
}

/** Parse + validasi model dari teks jawaban; `null` bila tidak ada blok. */
export function parseCalcModel(markdown: string): CalcParseResult | null {
  const raw = extractCalcFence(markdown);
  if (raw === null) return null;
  if (raw.length > MAX_FENCE) return { ok: false, reason: "block is too large" };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "Invalid JSON" };
  }
  return validateCalcModel(data);
}

/** Buang semua blok ```calc dari teks (UI tidak pernah menampilkan JSON-nya). */
export function stripCalcFence(markdown: string): string {
  return markdown.replace(FENCE_GLOBAL_RE, "");
}

/** Variabel yang dirujuk latex (urutan kemunculan, unik). */
export function latexVariableIds(latex: string): string[] {
  return [...new Set([...latex.matchAll(VAR_REF_RE)].map((match) => match[1]))];
}
