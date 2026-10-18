/**
 * Solver balik (Calc v2, Gerbang 4): "ubah masukan X agar hasil Y = nilai tertentu". Murni dan sinkron di atas `evaluateModel`.
 * Mencari tanda berubah di sekitar nilai sekarang (langkah bertambah geometris ke dua arah), lalu bisection. Batas evaluasi
 * tetap (≈ 250) sehingga biaya terprediksi walau model memuat INTEG.
 */

import { evaluateModel, setInputValue, toBase, type CompiledModel } from "./engine.ts";
import type { CalcInputs } from "./types.ts";

export const SOLVER_MAX_EVALUATIONS = 260;
const BRACKET_STEPS = 64; // titik per arah
const BRACKET_GROWTH = 1.6;
const BISECTION_ROUNDS = 100;

export type SolveRequest = {
  /** id variabel masukan skalar yang diubah. */
  inputId: string;
  /** id variabel hasil yang dikejar. */
  targetId: string;
  /** Nilai tujuan pada satuan hasil yang sedang tampil. */
  goal: number;
};

export type SolveOutcome =
  | { status: "ok"; /** Nilai masukan pada satuan yang sedang tampil. */ value: number; residual: number; evaluations: number }
  | { status: "no-root" | "invalid" | "missing"; evaluations: number };

/** Masukan skalar (bukan hasil, bukan deret) yang memengaruhi `targetId`, urut sesuai model. */
export function solvableInputs(compiled: CompiledModel, targetId: string): string[] {
  const byTarget = new Map(compiled.order.map((equation) => [equation.target, equation]));
  const reached = new Set<string>();
  const visit = (id: string) => {
    if (reached.has(id)) return;
    reached.add(id);
    byTarget.get(id)?.deps.forEach(visit);
  };
  visit(targetId);
  return compiled.model.variables
    .filter((variable) => !compiled.derived.has(variable.id) && !variable.values && reached.has(variable.id))
    .map((variable) => variable.id);
}

function clean(value: number): number {
  return Number(value.toPrecision(12));
}

export function solveForInput(compiled: CompiledModel, inputs: CalcInputs, request: SolveRequest): SolveOutcome {
  const { inputId, targetId, goal } = request;
  const variables = new Map(compiled.model.variables.map((variable) => [variable.id, variable]));
  const inputVariable = variables.get(inputId);
  const targetVariable = variables.get(targetId);
  const current = inputs[inputId];
  if (!inputVariable || !targetVariable || !current || !compiled.derived.has(targetId) || compiled.derived.has(inputId) || inputVariable.values) {
    return { status: "invalid", evaluations: 0 };
  }
  if (!solvableInputs(compiled, targetId).includes(inputId) || !Number.isFinite(goal)) return { status: "invalid", evaluations: 0 };

  const goalBase = toBase(targetVariable, goal, inputs[targetId]?.unit ?? targetVariable.unit);
  let evaluations = 0;
  // g(x) = hasil(x) - tujuan; null bila titik itu tidak terdefinisi (galat/kosong).
  const g = (x: number): number | null => {
    evaluations += 1;
    const result = evaluateModel(compiled, setInputValue(inputs, inputId, x))[targetId];
    return result?.status === "ok" && result.base !== null && Number.isFinite(result.base) ? result.base - goalBase : null;
  };

  // Masukan kosong: mulai dari 1. Bila hasil masih "missing" karena masukan LAIN kosong, tidak ada yang bisa dicari.
  const start = current.value ?? 1;
  const startProbe = evaluateModel(compiled, setInputValue(inputs, inputId, start))[targetId];
  if (startProbe?.status === "missing") return { status: "missing", evaluations: 1 };

  // Titik uji: nilai sekarang, lalu ±langkah yang tumbuh geometris (urut menjauhi nilai sekarang).
  const unit = Math.max(Math.abs(start), 1) * 0.05;
  // Besaran yang sekarang tidak negatif (tenor, bunga, massa, pokok) dicari hanya pada x >= 0; nilai negatif jarang bermakna dan
  // membuat solver menjawab "akar" yang tidak masuk akal. Masukan yang sedang negatif (mis. arus kas awal) dicari di dua arah.
  const nonNegative = start >= 0;
  const probes: number[] = nonNegative ? [start, 0] : [start];
  for (let k = 0; k < BRACKET_STEPS; k += 1) {
    const offset = unit * BRACKET_GROWTH ** k;
    probes.push(start + offset);
    if (!nonNegative || start - offset >= 0) probes.push(start - offset);
  }
  const ordered = [...probes].sort((a, b) => a - b);
  const samples = ordered.flatMap((x) => {
    const value = g(x);
    return value === null ? [] : [{ x, g: value }];
  });
  const exact = samples.find((sample) => sample.g === 0);
  if (exact) return { status: "ok", value: clean(exact.x), residual: 0, evaluations };

  // Pasangan bertetangga dengan tanda berbeda yang paling dekat dengan nilai sekarang.
  let bracket: [typeof samples[number], typeof samples[number]] | null = null;
  for (let i = 0; i + 1 < samples.length; i += 1) {
    const [a, b] = [samples[i], samples[i + 1]];
    if (Math.sign(a.g) === Math.sign(b.g)) continue;
    const distance = Math.min(Math.abs(a.x - start), Math.abs(b.x - start));
    const best = bracket ? Math.min(Math.abs(bracket[0].x - start), Math.abs(bracket[1].x - start)) : Infinity;
    if (distance < best) bracket = [a, b];
  }
  if (!bracket) return { status: "no-root", evaluations };

  let [lo, hi] = bracket;
  for (let round = 0; round < BISECTION_ROUNDS && evaluations < SOLVER_MAX_EVALUATIONS; round += 1) {
    const mid = (lo.x + hi.x) / 2;
    const value = g(mid);
    if (value === null) return { status: "no-root", evaluations };
    const point = { x: mid, g: value };
    if (value === 0) {
      lo = point;
      hi = point;
      break;
    }
    if (Math.sign(value) === Math.sign(lo.g)) lo = point;
    else hi = point;
    if (Math.abs(hi.x - lo.x) <= 1e-13 * Math.max(1, Math.abs(mid))) break;
  }
  const best = Math.abs(lo.g) <= Math.abs(hi.g) ? lo : hi;
  const residualBase = Math.abs(best.g);
  // Loncatan (asimtot, mis. 1/x): tanda berubah tetapi tidak ada akar sebenarnya.
  if (residualBase > 1e-6 * Math.max(1, Math.abs(goalBase))) return { status: "no-root", evaluations };
  // `x` sudah dalam satuan masukan yang sedang tampil (sama seperti nilai yang disimpan UI).
  return { status: "ok", value: clean(best.x), residual: residualBase, evaluations };
}
