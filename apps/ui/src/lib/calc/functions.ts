/**
 * Fungsi rumus interaktif bergaya spreadsheet (Calc v2, Gerbang 2a-2b). Perilaku IDENTIK dengan `Backend/ai/calc_functions.py`
 * (tabel golden di `scripts/test-calc.ts` dan `test_calc_functions.py`). Nama HURUF BESAR agar tidak bentrok dengan id variabel
 * (selalu huruf kecil). Argumen: angka atau deret (array angka). Murni; `Error` untuk galat domain (dipetakan ke status "error").
 * Penjumlahan selalu berurutan dari kiri agar hasil sama dengan backend.
 */

export const MAX_SERIES = 30;
const MAX_FACTORIAL = 170; // 171! melampaui float64

/** Angka, deret (array), atau matriks (array dari baris). */
export type CalcArg = number | number[] | number[][];

/** mathjs dapat menyerahkan Matrix; ubah ke array biasa. */
function plain(value: unknown): CalcArg {
  if (value && typeof value === "object" && "toArray" in value && typeof (value as { toArray: unknown }).toArray === "function") {
    return (value as { toArray: () => number[] }).toArray();
  }
  return value as CalcArg;
}

function scalar(value: CalcArg, name: string): number {
  const arg = plain(value);
  if (Array.isArray(arg)) throw new Error(`${name} must be a single number, not a series`);
  return arg;
}

function deepFlatten(value: unknown): number[] {
  return Array.isArray(value) ? value.flatMap(deepFlatten) : [value as number];
}

/** Deret untuk fungsi agregat: matriks diratakan baris demi baris (sama dengan backend yang menerima daftar datar). */
function series(value: CalcArg, name: string): number[] {
  const arg = plain(value);
  if (!Array.isArray(arg) || arg.length === 0) throw new Error(`${name} must be a series`);
  return deepFlatten(arg);
}

/** Vektor 1 dimensi (bukan matriks). */
function vector(value: CalcArg, name: string): number[] {
  const arg = plain(value);
  if (!Array.isArray(arg) || arg.length === 0 || Array.isArray(arg[0])) throw new Error(`${name} must be a vector`);
  return arg as number[];
}

function integer(value: CalcArg, name: string): number {
  const number = scalar(value, name);
  if (!Number.isFinite(number) || !Number.isInteger(number)) throw new Error(`${name} must be an integer`);
  return number;
}

function flatten(args: CalcArg[]): number[] {
  return args.flatMap((arg) => deepFlatten(plain(arg)));
}

function total(values: number[]): number {
  let sum = 0;
  for (const value of values) sum += value;
  return sum;
}

function rate(value: CalcArg): number {
  const number = scalar(value, "rate");
  if (!Number.isFinite(number) || number <= -1) throw new Error("rate must be > -1");
  return number;
}

function fact(n: CalcArg): number {
  const count = integer(n, "n");
  if (count < 0 || count > MAX_FACTORIAL) throw new Error("n di luar 0..170");
  let result = 1;
  for (let i = 2; i <= count; i += 1) result *= i;
  return result;
}

function pair(n: CalcArg, k: CalcArg): [number, number] {
  const totalCount = integer(n, "n");
  const choose = integer(k, "k");
  if (choose < 0 || choose > totalCount || totalCount > MAX_FACTORIAL) throw new Error("butuh 0 <= k <= n <= 170");
  return [totalCount, choose];
}

function ncr(n: CalcArg, k: CalcArg): number {
  const [all, chosen] = pair(n, k);
  const small = Math.min(chosen, all - chosen);
  let result = 1;
  // C(n, k) bertahap: hasil antara selalu bulat, jadi tidak ada galat pembulatan yang menumpuk.
  for (let i = 1; i <= small; i += 1) result = (result * (all - small + i)) / i;
  return result > 2 ** 53 ? result : Math.round(result);
}

function npr(n: CalcArg, k: CalcArg): number {
  const [all, chosen] = pair(n, k);
  let result = 1;
  for (let i = 0; i < chosen; i += 1) result *= all - i;
  return result;
}

function npvAt(r: number, flows: number[]): number {
  return total(flows.map((flow, period) => flow / (1 + r) ** period));
}

/** Sum c_t/(1+rate)^t dengan t mulai 0 (c0 = arus kas sekarang, tanpa diskon); argumen skalar dan deret boleh dicampur. */
function npv(r: CalcArg, ...cashflows: CalcArg[]): number {
  const base = rate(r);
  const flows = flatten(cashflows);
  if (flows.length === 0) throw new Error("NPV butuh minimal satu arus kas");
  return npvAt(base, flows);
}

const IRR_GRID_STEPS = 1100; // r = (i - 99) / 100 -> -0,99 .. 10,00
const IRR_BISECTIONS = 200;

/** Laju yang membuat NPV = 0: pergantian tanda PERTAMA pada grid lalu bisection (hasil desimal, 0,15 = 15%). */
function irr(...cashflows: CalcArg[]): number {
  const flows = flatten(cashflows);
  if (flows.length < 2 || !(flows.some((f) => f > 0) && flows.some((f) => f < 0))) {
    throw new Error("IRR butuh arus kas bertanda positif dan negatif");
  }
  let previousRate = (0 - 99) / 100;
  let previous = npvAt(previousRate, flows);
  if (previous === 0) return previousRate;
  for (let step = 1; step < IRR_GRID_STEPS; step += 1) {
    const current = (step - 99) / 100;
    const value = npvAt(current, flows);
    if (value === 0) return current;
    if (previous * value < 0) {
      let low = previousRate;
      let high = current;
      let fLow = previous;
      for (let i = 0; i < IRR_BISECTIONS; i += 1) {
        const mid = (low + high) / 2;
        const fMid = npvAt(mid, flows);
        if (fMid === 0) return mid;
        if (fLow * fMid < 0) high = mid;
        else {
          low = mid;
          fLow = fMid;
        }
      }
      return (low + high) / 2;
    }
    previousRate = current;
    previous = value;
  }
  throw new Error("IRR wasn't found in the range -99% .. 1000%");
}

/** Cicilan per periode (akhir periode), positif untuk pv positif; rate = 0 -> pv/n. */
function pmt(r: CalcArg, n: CalcArg, pv: CalcArg): number {
  const base = rate(r);
  const periods = scalar(n, "n");
  const principal = scalar(pv, "pv");
  if (!Number.isFinite(periods) || periods <= 0) throw new Error("n must be > 0");
  if (base === 0) return principal / periods;
  return (principal * base) / (1 - (1 + base) ** -periods);
}

function fv(r: CalcArg, n: CalcArg, pv: CalcArg): number {
  return scalar(pv, "pv") * (1 + rate(r)) ** scalar(n, "n");
}

function pvOf(r: CalcArg, n: CalcArg, future: CalcArg): number {
  return scalar(future, "fv") / (1 + rate(r)) ** scalar(n, "n");
}

const sum = (values: CalcArg) => total(series(values, "SUM"));
const mean = (values: CalcArg) => {
  const data = series(values, "MEAN");
  return total(data) / data.length;
};
const median = (values: CalcArg) => {
  const data = [...series(values, "MEDIAN")].sort((a, b) => a - b);
  const middle = Math.floor(data.length / 2);
  return data.length % 2 ? data[middle] : (data[middle - 1] + data[middle]) / 2;
};
const count = (values: CalcArg) => series(values, "COUNT").length;
const min = (values: CalcArg) => Math.min(...series(values, "MIN"));
const max = (values: CalcArg) => Math.max(...series(values, "MAX"));

function squares(data: number[]): number {
  const center = total(data) / data.length;
  return total(data.map((value) => (value - center) ** 2));
}
const varp = (values: CalcArg) => {
  const data = series(values, "VARP");
  return squares(data) / data.length;
};
const variance = (values: CalcArg) => {
  const data = series(values, "VAR");
  if (data.length < 2) throw new Error("VAR butuh minimal 2 data");
  return squares(data) / (data.length - 1);
};
const stdp = (values: CalcArg) => Math.sqrt(varp(values));
const std = (values: CalcArg) => Math.sqrt(variance(values));

function at(values: CalcArg, i: CalcArg): number {
  const data = vector(values, "AT");
  const index = integer(i, "i");
  if (index < 1 || index > data.length) throw new Error("index is outside the series");
  return data[index - 1];
}

function dot(a: CalcArg, b: CalcArg): number {
  const first = vector(a, "DOT");
  const second = vector(b, "DOT");
  if (first.length !== second.length) throw new Error("the series must have the same length");
  return total(first.map((x, i) => x * second[i]));
}

const norm = (a: CalcArg) => Math.sqrt(total(vector(a, "NORM").map((x) => x * x)));

function cross(a: CalcArg, b: CalcArg, i: CalcArg): number {
  const first = vector(a, "CROSS");
  const second = vector(b, "CROSS");
  if (first.length !== 3 || second.length !== 3) throw new Error("CROSS butuh vektor 3 komponen");
  const index = integer(i, "i");
  if (index < 1 || index > 3) throw new Error("the component must be 1..3");
  const j = index % 3;
  const k = (index + 1) % 3;
  return first[j] * second[k] - first[k] * second[j];
}

// ---- Matriks kecil (sisi <= 4), Calc v2 2c. Hanya frontend; backend hanya memvalidasi nama. ----
const SINGULAR_TOLERANCE = 1e-12;

function matrix(value: CalcArg, name: string): number[][] {
  const arg = plain(value);
  if (!Array.isArray(arg) || arg.length === 0 || !arg.every((row) => Array.isArray(row) && row.length === (arg[0] as number[]).length)) {
    throw new Error(`${name} must be a matrix`);
  }
  return arg as number[][];
}

function squareMatrix(value: CalcArg, name: string): number[][] {
  const m = matrix(value, name);
  if (m.length !== m[0].length) throw new Error(`${name} must be a square matrix`);
  return m;
}

function cell(m: number[][], i: CalcArg, j: CalcArg, name: string): number {
  const row = integer(i, "i");
  const col = integer(j, "j");
  if (row < 1 || row > m.length || col < 1 || col > m[0].length) throw new Error(`${name}: indeks di luar matriks`);
  return m[row - 1][col - 1];
}

/** Eliminasi Gauss dengan pivot parsial pada [A | B]; mengembalikan determinan A dan matriks tereduksi (A menjadi identitas). */
function gaussJordan(a: number[][], b: number[][]): { det: number; solved: number[][] } {
  const n = a.length;
  const work = a.map((row, i) => [...row, ...b[i]]);
  const scale = Math.max(...a.flat().map(Math.abs), 1e-300);
  let det = 1;
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(work[row][col]) > Math.abs(work[pivot][col])) pivot = row;
    if (Math.abs(work[pivot][col]) <= SINGULAR_TOLERANCE * scale) return { det: 0, solved: [] };
    if (pivot !== col) {
      [work[pivot], work[col]] = [work[col], work[pivot]];
      det = -det;
    }
    det *= work[col][col];
    const lead = work[col][col];
    work[col] = work[col].map((v) => v / lead);
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = work[row][col];
      if (factor !== 0) work[row] = work[row].map((v, k) => v - factor * work[col][k]);
    }
  }
  return { det, solved: work.map((row) => row.slice(n)) };
}

const identity = (n: number) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));

function det(value: CalcArg): number {
  const m = squareMatrix(value, "DET");
  return gaussJordan(m, identity(m.length)).det;
}

function trace(value: CalcArg): number {
  const m = squareMatrix(value, "TRACE");
  return total(m.map((row, i) => row[i]));
}

const mat = (value: CalcArg, i: CalcArg, j: CalcArg) => cell(matrix(value, "MAT"), i, j, "MAT");

function inv(value: CalcArg, i: CalcArg, j: CalcArg): number {
  const m = squareMatrix(value, "INV");
  const { solved } = gaussJordan(m, identity(m.length));
  if (solved.length === 0) throw new Error("matriks singular");
  return cell(solved, i, j, "INV");
}

function matmul(a: CalcArg, b: CalcArg, i: CalcArg, j: CalcArg): number {
  const left = matrix(a, "MATMUL");
  const right = matrix(b, "MATMUL");
  if (left[0].length !== right.length) throw new Error("the columns of A must equal the rows of B");
  const row = integer(i, "i");
  const col = integer(j, "j");
  if (row < 1 || row > left.length || col < 1 || col > right[0].length) throw new Error("MATMUL: index is outside the result");
  return total(left[row - 1].map((value, k) => value * right[k][col - 1]));
}

function solve(a: CalcArg, b: CalcArg, i: CalcArg): number {
  const m = squareMatrix(a, "SOLVE");
  const arg = plain(b);
  const rhs = Array.isArray(arg) && Array.isArray(arg[0]) ? (arg as number[][]).map((row) => row[0]) : vector(b, "SOLVE");
  if (rhs.length !== m.length) throw new Error("the length of b must equal the size of A");
  const { solved } = gaussJordan(m, rhs.map((value) => [value]));
  if (solved.length === 0) throw new Error("matriks singular");
  const index = integer(i, "i");
  if (index < 1 || index > m.length) throw new Error("indeks di luar solusi");
  return solved[index - 1][0];
}

export type CalcFunction = (...args: CalcArg[]) => number;

/** mathjs menolak fungsi skalar pada array; versi ini berlaku per elemen pada deret (sama dengan backend `_ELEMENTWISE`). */
function elementwise(fn: (x: number) => number): (x: CalcArg) => CalcArg {
  const map = (value: unknown): unknown => (Array.isArray(value) ? value.map(map) : fn(value as number));
  return (x) => map(plain(x)) as CalcArg;
}

const roundHalfAway = (x: number) => Math.sign(x) * Math.floor(Math.abs(x) + 0.5);

const ELEMENTWISE_MATH = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, log: Math.log, log10: Math.log10, log2: Math.log2,
  floor: Math.floor, ceil: Math.ceil, round: roundHalfAway, sign: Math.sign,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
} as const;

export const CALC_FUNCTIONS: Readonly<Record<string, CalcFunction>> = Object.freeze({
  ...Object.fromEntries(Object.entries(ELEMENTWISE_MATH).map(([name, fn]) => [name, elementwise(fn) as unknown as CalcFunction])),
  FACT: fact,
  NCR: ncr,
  NPR: npr,
  NPV: npv,
  IRR: irr,
  PMT: pmt,
  FV: fv,
  PV: pvOf,
  SUM: sum,
  MEAN: mean,
  MEDIAN: median,
  COUNT: count,
  MIN: min,
  MAX: max,
  STD: std,
  STDP: stdp,
  VAR: variance,
  VARP: varp,
  AT: at,
  DOT: dot,
  NORM: norm,
  CROSS: cross,
  DET: det,
  TRACE: trace,
  MAT: mat,
  INV: inv,
  MATMUL: matmul,
  SOLVE: solve,
});

export const CALC_FUNCTION_NAMES: readonly string[] = Object.freeze(Object.keys(CALC_FUNCTIONS));

/** Pengidentifikasi yang diterima validator rumus interaktif: fungsi di atas + DERIV/INTEG (raw, diurus mesin lewat hook). */
export const CALC_EXTRA_IDENTIFIERS: readonly string[] = Object.freeze(["DERIV", "INTEG"]);

/** Opsi compileSafeExpression untuk rumus interaktif (parse.ts dan engine.ts memakai yang sama). */
export const CALC_COMPILE_OPTIONS = Object.freeze({ elementwise: true, extraIdentifiers: CALC_EXTRA_IDENTIFIERS });
