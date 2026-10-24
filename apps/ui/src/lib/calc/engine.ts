/**
 * Mesin hitung rumus interaktif: urutan topologis persamaan, evaluasi dengan `safe-math` (mathjs terbatas), dan konversi satuan.
 * Murni dan sinkron; UI menyimpan `CalcInputs` lalu memanggil `evaluateModel` setiap ada perubahan.
 */

import { CALCULUS_HOOK_KEY, compileSafeExpression } from "../safe-math.ts";
import { CALC_COMPILE_OPTIONS, CALC_FUNCTIONS, MAX_SERIES } from "./functions.ts";
import { MAX_EXPR_CHARS } from "./parse.ts";
import type {
  CalcInputs,
  CalcModel,
  CalcResult,
  CalcResults,
  CalcScenario,
  CalcUnit,
  CalcVariable,
} from "./types.ts";

type CompiledEquation = {
  id: string;
  target: string;
  deps: string[];
  /** Memakai DERIV/INTEG: rantai yang dievaluasi ulang oleh kalkulus tidak boleh memuat persamaan seperti ini (tanpa bersarang). */
  usesCalculus: boolean;
  evaluate: (scope: Record<string, unknown>) => number;
};

/** Nilai dasar variabel: angka, deret (array), atau matriks (array dari baris). */
type BaseValue = number | number[] | number[][];

export type CompiledModel = {
  model: CalcModel;
  /** Persamaan berurutan: dependensi selalu dihitung lebih dulu. */
  order: CompiledEquation[];
  /** id variabel hasil hitungan. */
  derived: Set<string>;
};

export type CompileResult = { ok: true; compiled: CompiledModel } | { ok: false; reason: string };

const BASE_UNIT: Pick<CalcUnit, "factor" | "offset"> = { factor: 1, offset: 0 };

/** Satuan (simbol) → faktor/offset; simbol satuan dasar atau null → identitas. */
function unitSpec(variable: CalcVariable, symbol: string | null): Pick<CalcUnit, "factor" | "offset"> {
  if (symbol === null || symbol === variable.unit) return BASE_UNIT;
  return variable.units.find((unit) => unit.symbol === symbol) ?? BASE_UNIT;
}

export function toBase(variable: CalcVariable, value: number, symbol: string | null): number {
  const { factor, offset } = unitSpec(variable, symbol);
  return value * factor + offset;
}

export function fromBase(variable: CalcVariable, base: number, symbol: string | null): number {
  const { factor, offset } = unitSpec(variable, symbol);
  return (base - offset) / factor;
}

/** Semua satuan yang bisa dipilih untuk variabel (dasar lebih dulu). */
export function unitChoices(variable: CalcVariable): string[] {
  const base = variable.unit ? [variable.unit] : [];
  return [...base, ...variable.units.map((unit) => unit.symbol)];
}

/** Kompilasi persamaan + urut topologis. Gagal bila ekspresi ditolak safe-math atau ada siklus. */
export function compileModel(model: CalcModel): CompileResult {
  const ids = model.variables.map((variable) => variable.id);
  const idSet = new Set(ids);
  const pending: CompiledEquation[] = [];
  for (const equation of model.equations) {
    const result = compileSafeExpression(equation.expr, ids, MAX_EXPR_CHARS, CALC_FUNCTIONS, CALC_COMPILE_OPTIONS);
    if (!result.ok) return { ok: false, reason: `${equation.id}: ${result.reason}` };
    const deps = [...new Set((equation.expr.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) ?? []).filter((name) => idSet.has(name)))];
    const usesCalculus = /\b(?:DERIV|INTEG)\b/.test(equation.expr);
    pending.push({ id: equation.id, target: equation.target, deps, usesCalculus, evaluate: result.evaluate });
  }
  const derived = new Set(pending.map((equation) => equation.target));
  const order: CompiledEquation[] = [];
  const done = new Set<string>();
  while (pending.length > 0) {
    const index = pending.findIndex((equation) => equation.deps.every((dep) => !derived.has(dep) || done.has(dep)));
    if (index === -1) return { ok: false, reason: "circular equation dependency" };
    const [next] = pending.splice(index, 1);
    order.push(next);
    done.add(next.target);
  }
  return { ok: true, compiled: { model, order, derived } };
}

/** Masukan awal: nilai model (satuan dasar) untuk variabel bukan-hasil; satuan terpilih = satuan dasar. */
export function defaultInputs(model: CalcModel): CalcInputs {
  const inputs: CalcInputs = {};
  for (const variable of model.variables) {
    inputs[variable.id] = variable.values
      ? { value: null, unit: variable.unit, values: [...variable.values] }
      : { value: variable.value, unit: variable.unit };
  }
  return inputs;
}

/** Masukan skenario model: nilai awal + perubahan (satuan dasar; satuan terpilih awal = satuan dasar, jadi nilainya langsung dipakai). */
export function scenarioInputs(base: CalcInputs, scenario: CalcScenario): CalcInputs {
  return scenario.changes.reduce((inputs, change) => setInputValue(inputs, change.id, change.value), base);
}

/** Ganti seluruh deret masukan (sel kosong = null); panjang dibatasi MAX_SERIES. */
export function setInputSeries(inputs: CalcInputs, id: string, values: Array<number | null>): CalcInputs {
  const current = inputs[id];
  if (!current?.values) return inputs;
  const cleaned = values.slice(0, MAX_SERIES).map((value) => (value !== null && Number.isFinite(value) ? value : null));
  return { ...inputs, [id]: { ...current, values: cleaned } };
}

/** Ubah nilai masukan (pada satuan yang sedang terpilih). `null` mengosongkan. */
export function setInputValue(inputs: CalcInputs, id: string, value: number | null): CalcInputs {
  const current = inputs[id];
  if (!current) return inputs;
  return { ...inputs, [id]: { ...current, value: value !== null && Number.isFinite(value) ? value : null } };
}

/**
 * Ganti satuan terpilih. Besaran fisik dipertahankan: angka yang tampil dikonversi ke satuan baru
 * (mis. 2 kg → 2000 g), bukan angka yang sama dengan satuan berbeda.
 */
export function setInputUnit(model: CalcModel, inputs: CalcInputs, id: string, symbol: string): CalcInputs {
  const variable = model.variables.find((item) => item.id === id);
  const current = inputs[id];
  if (!variable || !current || !unitChoices(variable).includes(symbol)) return inputs;
  const convert = (value: number | null) =>
    value === null ? null : fromBase(variable, toBase(variable, value, current.unit), symbol);
  if (current.values) return { ...inputs, [id]: { value: null, unit: symbol, values: current.values.map(convert) } };
  return { ...inputs, [id]: { value: convert(current.value), unit: symbol } };
}

/** Ratakan deret satuan menjadi matriks baris-demi-baris bila variabel punya `shape` (fungsi matriks menerima array dari baris). */
function structure(variable: CalcVariable, flat: number[]): number[] | number[][] {
  if (!variable.shape) return flat;
  const [rows, cols] = variable.shape;
  return Array.from({ length: rows }, (_, row) => flat.slice(row * cols, (row + 1) * cols));
}

const SIMPSON_INTERVALS = 200; // genap; tetap agar biaya terbatas
const DERIV_STEP = 1e-3;

type CalculusNode = { type?: string; name?: string; compile: () => { evaluate: (scope: unknown) => unknown } };

/** Hook kalkulus numerik (DERIV/INTEG): fx = variabel hasil, x = masukan skalar; rantai fx dievaluasi ulang dengan x ditimpa. */
function calculusHook(compiled: CompiledModel, values: Map<string, BaseValue>) {
  const byTarget = new Map(compiled.order.map((equation) => [equation.target, equation]));
  const variableIds = new Map(compiled.model.variables.map((variable) => [variable.id, variable]));

  const chainValue = (fxId: string, xId: string, x: number): number => {
    const needed = new Set<string>();
    const visit = (id: string) => {
      const equation = byTarget.get(id);
      if (!equation || needed.has(id)) return;
      needed.add(id);
      equation.deps.forEach(visit);
    };
    visit(fxId);
    const local = new Map(values);
    local.set(xId, x);
    for (const equation of compiled.order) {
      if (!needed.has(equation.target)) continue;
      if (equation.usesCalculus) throw new Error("DERIV/INTEG can't be nested");
      const scope: Record<string, unknown> = {};
      for (const dep of equation.deps) scope[dep] = local.get(dep);
      local.set(equation.target, equation.evaluate(scope));
    }
    const result = local.get(fxId);
    if (typeof result !== "number" || !Number.isFinite(result)) throw new Error("fx doesn't produce a number");
    return result;
  };

  return (kind: "DERIV" | "INTEG", args: CalculusNode[], scope: unknown): number => {
    const [fxNode, xNode] = args;
    if (fxNode?.type !== "SymbolNode" || xNode?.type !== "SymbolNode" || !fxNode.name || !xNode.name) {
      throw new Error(`${kind}: the first and second arguments must be variable ids`);
    }
    const fxId = fxNode.name;
    const xId = xNode.name;
    const xVariable = variableIds.get(xId);
    if (!compiled.derived.has(fxId)) throw new Error(`${kind}: '${fxId}' must be a result variable`);
    if (!xVariable || compiled.derived.has(xId) || xVariable.values) throw new Error(`${kind}: '${xId}' must be a scalar input`);
    const x0 = values.get(xId);
    if (typeof x0 !== "number") throw new Error(`${kind}: '${xId}' has no value yet`);
    const evaluateArg = (node: CalculusNode): number => {
      const value = node.compile().evaluate(scope);
      if (typeof value !== "number" || !Number.isFinite(value)) throw new Error(`${kind}: the bounds must be numbers`);
      return value;
    };
    const f = (x: number) => chainValue(fxId, xId, x);
    if (kind === "DERIV") {
      if (args.length !== 2) throw new Error("DERIV(fx, x) butuh tepat 2 argumen");
      // Beda-pusat dengan ekstrapolasi Richardson: galat O(h^4).
      const h = DERIV_STEP * Math.max(1, Math.abs(x0));
      const central = (step: number) => (f(x0 + step) - f(x0 - step)) / (2 * step);
      return (4 * central(h / 2) - central(h)) / 3;
    }
    if (args.length !== 4) throw new Error("INTEG(fx, x, a, b) butuh 4 argumen");
    const a = evaluateArg(args[2]);
    const b = evaluateArg(args[3]);
    // Aturan Simpson; h negatif (a > b) otomatis memberi integral bertanda negatif.
    const h = (b - a) / SIMPSON_INTERVALS;
    let sum = f(a) + f(b);
    for (let i = 1; i < SIMPSON_INTERVALS; i += 1) sum += (i % 2 ? 4 : 2) * f(a + i * h);
    return (sum * h) / 3;
  };
}

const CANCELLATION_EPSILON = 1e-12;

/**
 * Hasil yang beberapa ordo di bawah galat pembulatan masukan skalarnya adalah nol yang bocor (0,3 - (0,1 + 0,2) = 5e-17; NPV pada
 * IRR = 1,4e-7 dari arus kas jutaan). Hanya NILAI TAMPIL yang dijadikan 0 (agar tidak muncul notasi ilmiah); `base` tetap apa adanya sehingga
 * rantai hitung dan solver tidak terpengaruh (mis. 1/z memang menuju 0 tanpa pernah menjadi akar). Skala diambil dari semua masukan (skalar, deret, matriks).
 */
function snapCancellation(result: number, deps: string[], values: Map<string, BaseValue>): number {
  if (result === 0 || !Number.isFinite(result)) return result;
  let scale = 0;
  for (const dep of deps) {
    const value = values.get(dep);
    // Deret/matriks: skala = unsur terbesar (mis. arus kas jutaan pada NPV/IRR).
    const elements = Array.isArray(value) ? (value as Array<number | number[]>).flat() : value === undefined ? [] : [value];
    for (const element of elements) if (typeof element === "number") scale = Math.max(scale, Math.abs(element));
  }
  return scale > 0 && Math.abs(result) <= CANCELLATION_EPSILON * scale ? 0 : result;
}

/** Hitung semua variabel. Masukan kosong → hasil yang bergantung padanya berstatus "missing". */
export function evaluateModel(compiled: CompiledModel, inputs: CalcInputs): CalcResults {
  const variables = new Map(compiled.model.variables.map((variable) => [variable.id, variable]));
  const results: CalcResults = {};
  const values = new Map<string, BaseValue>();

  for (const variable of compiled.model.variables) {
    if (compiled.derived.has(variable.id)) continue;
    const input = inputs[variable.id];
    if (variable.values) {
      // Deret/matriks masukan: semua sel harus terisi; satuan dikonversi per elemen ke satuan dasar.
      const cells = input?.values ?? [];
      if (cells.length === 0 || cells.some((cell) => cell === null)) {
        results[variable.id] = { status: "missing", base: null, display: null, missing: [variable.id] };
      } else {
        const flat = (cells as number[]).map((cell) => toBase(variable, cell, input?.unit ?? null));
        values.set(variable.id, structure(variable, flat));
        results[variable.id] = { status: "ok", base: null, display: null, missing: [] };
      }
      continue;
    }
    if (!input || input.value === null) {
      results[variable.id] = { status: "missing", base: null, display: null, missing: [variable.id] };
      continue;
    }
    const base = toBase(variable, input.value, input.unit);
    values.set(variable.id, base);
    results[variable.id] = { status: "ok", base, display: input.value, missing: [] };
  }

  const hook = calculusHook(compiled, values);

  for (const equation of compiled.order) {
    const variable = variables.get(equation.target)!;
    const missing = [
      ...new Set(equation.deps.flatMap((dep) => (results[dep]?.status === "ok" ? [] : results[dep]?.missing ?? [dep]))),
    ];
    const failedDep = equation.deps.some((dep) => results[dep]?.status === "error");
    let result: CalcResult;
    if (failedDep) {
      result = { status: "error", base: null, display: null, missing: [] };
    } else if (missing.length > 0) {
      result = { status: "missing", base: null, display: null, missing };
    } else {
      try {
        const scope: Record<string, unknown> = {};
        for (const dep of equation.deps) scope[dep] = values.get(dep);
        if (equation.usesCalculus) scope[CALCULUS_HOOK_KEY] = hook;
        const base = equation.evaluate(scope);
        values.set(variable.id, base);
        const unit = inputs[variable.id]?.unit ?? variable.unit;
        result = { status: "ok", base, display: fromBase(variable, snapCancellation(base, equation.deps, values), unit), missing: [] };
      } catch {
        result = { status: "error", base: null, display: null, missing: [] };
      }
    }
    results[variable.id] = result;
  }
  return results;
}
