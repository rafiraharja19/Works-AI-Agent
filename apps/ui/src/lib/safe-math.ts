import { create, all, type MathNode } from "mathjs";

/**
 * Instance mathjs terbatas -- ikuti rekomendasi keamanan resmi mathjs
 * (https://mathjs.org/docs/expressions/security.html): nonaktifkan
 * "import" dan "createUnit", dua fungsi yang bisa dipakai membuka celah
 * eksekusi/override perilaku global kalau dibiarkan aktif untuk ekspresi
 * dari sumber tak tepercaya.
 */
const mathInstance = create(all);
// Harus sebelum "import" dinonaktifkan di bawah (rawCalculus adalah deklarasi fungsi sehingga ter-hoist).
mathInstance.import({ DERIV: rawCalculus("DERIV"), INTEG: rawCalculus("INTEG") }, { override: true });
mathInstance.import(
  {
    import: function () {
      throw new Error("Function import is disabled");
    },
    createUnit: function () {
      throw new Error("Function createUnit is disabled");
    },
  },
  { override: true },
);

const MAX_EXPRESSION_LENGTH = 200;

/** Kunci scope untuk hook kalkulus numerik (Calc v2 2c); tidak bisa ditulis pengguna karena "_" ganda tidak ada di daftar identifier. */
export const CALCULUS_HOOK_KEY = "__calculus";

/**
 * DERIV/INTEG menerima argumen MENTAH (rawArgs): id variabel dibaca sebagai nama, bukan nilai. Fungsi hanya meneruskan ke hook
 * yang disediakan mesin rumus interaktif lewat scope; tanpa hook (mis. ekspresi grafik) hasilnya galat. Nama baru ini tidak
 * masuk whitelist grafik, jadi tetap tidak bisa dipakai di luar rumus interaktif.
 */
function rawCalculus(kind: "DERIV" | "INTEG") {
  const fn = (args: unknown[], _math: unknown, scope: { get: (key: string) => unknown }) => {
    const hook = scope.get(CALCULUS_HOOK_KEY);
    if (typeof hook !== "function") throw new Error("Numerical calculus is only available in interactive formulas.");
    return hook(kind, args, scope);
  };
  (fn as unknown as { rawArgs: boolean }).rawArgs = true;
  return fn;
}

/** Whitelist eksplisit -- BUKAN "semua yang didukung mathjs" (mathjs
 * punya banyak fungsi eksotis yang tidak perlu diberkati tanpa tinjauan). */
const ALLOWED_FUNCTIONS = new Set([
  "sin", "cos", "tan", "asin", "acos", "atan", "atan2",
  "sqrt", "abs", "exp", "log", "log10", "log2",
  "pow", "min", "max", "floor", "ceil", "round", "sign",
  "sinh", "cosh", "tanh",
]);
const ALLOWED_CONSTANTS = new Set(["pi", "e", "tau"]);

// Sama persis dengan ALLOWED_CHARS_PATTERN di backend (safe_math.py) --
// TIDAK ada ";", "{", "}", "=", kutip, backtick.
const ALLOWED_CHARS_PATTERN = /^[a-zA-Z0-9_+\-*/^%.,()\s]*$/;
const IDENTIFIER_PATTERN = /[a-zA-Z_][a-zA-Z0-9_]*/g;

const DOT_OPERATORS: Record<string, [string, string]> = {
  multiply: [".*", "dotMultiply"],
  divide: ["./", "dotDivide"],
  pow: [".^", "dotPow"],
};

/** Ubah * / ^ biner menjadi operator per-elemen (.* ./ .^); untuk skalar hasilnya sama persis. */
function toElementwise(root: MathNode): MathNode {
  // mathjs tidak menelusuri anak dari node pengganti, jadi anak ditransformasi rekursif secara eksplisit.
  const visit = (node: MathNode): MathNode => {
    const operator = node as unknown as { type: string; fn: string; args: MathNode[]; implicit?: boolean };
    const mapping = operator.type === "OperatorNode" ? DOT_OPERATORS[operator.fn] : undefined;
    if (!mapping || operator.args.length !== 2) return node;
    const OperatorNode = (mathInstance as unknown as { OperatorNode: new (...args: unknown[]) => MathNode }).OperatorNode;
    return new OperatorNode(mapping[0], mapping[1], operator.args.map((arg) => arg.transform(visit)), operator.implicit);
  };
  return root.transform(visit);
}

export type SafeExpressionResult =
  | { ok: true; evaluate: (scope: Record<string, unknown>) => number }
  | { ok: false; reason: string };

/**
 * Validasi + compile ekspresi matematika dari sumber semi-tepercaya (LLM)
 * sebelum boleh dievaluasi. `allowedVariables` HARUS berisi persis nama
 * parameter yang dideklarasikan backend + "x" (variabel independen) --
 * identifier lain di luar itu (termasuk nama fungsi di luar whitelist)
 * ditolak.
 *
 * Ini lapis kedua pertahanan -- backend sudah memvalidasi ekspresi
 * serupa (lihat safe_math.py) sebelum mengirimnya, tapi lapis ini WAJIB
 * tetap jalan di sini juga: berbeda dari artifact "web-app" yang
 * dieksekusi di iframe ter-sandbox (origin terisolasi), evaluasi
 * ekspresi di sini terjadi di origin yang SAMA dengan aplikasi.
 */
export function compileSafeExpression(
  expression: string,
  allowedVariables: string[],
  maxLength: number = MAX_EXPRESSION_LENGTH,
  /** Fungsi tambahan khusus pemanggil (rumus interaktif: NPV, FACT, ...); tidak mengubah whitelist grafik. */
  extraFunctions: Readonly<Record<string, (...args: never[]) => number>> = {},
  /** `elementwise`: * / ^ berlaku per elemen pada deret (rumus interaktif); tanpa ini mathjs memakai aljabar matriks. */
  options: { elementwise?: boolean; extraIdentifiers?: readonly string[] } = {},
): SafeExpressionResult {
  const trimmed = expression.trim();

  if (!trimmed) {
    return { ok: false, reason: "The expression is empty." };
  }
  if (trimmed.length > maxLength) {
    return { ok: false, reason: `The expression is longer than ${maxLength} characters.` };
  }
  if (!ALLOWED_CHARS_PATTERN.test(trimmed)) {
    return { ok: false, reason: "The expression contains characters that aren't allowed." };
  }

  const allowedIdentifiers = new Set([
    ...allowedVariables,
    ...ALLOWED_FUNCTIONS,
    ...ALLOWED_CONSTANTS,
    ...Object.keys(extraFunctions),
    ...(options.extraIdentifiers ?? []),
  ]);
  const identifiers = trimmed.match(IDENTIFIER_PATTERN) ?? [];
  for (const identifier of identifiers) {
    if (!allowedIdentifiers.has(identifier)) {
      return { ok: false, reason: `The identifier "${identifier}" isn't allowed.` };
    }
  }

  try {
    const parsed = mathInstance.parse(trimmed);
    const node = options.elementwise ? toElementwise(parsed) : parsed;
    const compiled = node.compile();
    return {
      ok: true,
      evaluate: (scope: Record<string, unknown>) => {
        // Scope BARU tiap panggilan -- kalaupun entah bagaimana sebuah
        // assignment lolos (walau "=" sudah diblokir di level karakter),
        // tidak ada state yang bisa bocor antar evaluasi.
        const result = compiled.evaluate({ ...extraFunctions, ...scope });
        if (typeof result !== "number" || !Number.isFinite(result)) {
          throw new Error("The result isn't a valid number.");
        }
        return result;
      },
    };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "The expression is invalid.",
    };
  }
}

/** Struktur hasil identik dengan SafeExpressionResult (ok+evaluate vs
 * ok:false+reason) -- alias terpisah supaya nama di call-site tetap jelas
 * ini hasil turunan, bukan hasil compile ekspresi biasa. */
export type SafeDerivativeResult = SafeExpressionResult;

/**
 * Turunan simbolik (mathjs `derivative()`) dari expression yang SUDAH lolos
 * compileSafeExpression -- dipakai utk marker analitik (titik kritis) di
 * parametric-chart. Bukan lapis keamanan baru: karena input berupa AST hasil
 * parse ulang dari string yang sama, whitelist karakter/identifier di
 * compileSafeExpression tetap berlaku sebagai gatekeeper satu-satunya.
 * mathjs tidak mendukung turunan simbolik utk sebagian fungsi whitelist
 * (mis. min/max/floor/ceil/round/sign) -- itu dilaporkan lewat "ok: false",
 * BUKAN exception yang bocor ke caller.
 */
export function deriveSafeExpression(
  expression: string,
  variable: string,
  allowedVariables: string[],
): SafeDerivativeResult {
  const base = compileSafeExpression(expression, allowedVariables);
  if (!base.ok) return { ok: false, reason: base.reason };

  try {
    const node = mathInstance.parse(expression.trim());
    const derivativeNode = mathInstance.derivative(node, variable);
    const compiled = derivativeNode.compile();
    return {
      ok: true,
      evaluate: (scope: Record<string, unknown>) => {
        const result = compiled.evaluate({ ...scope });
        if (typeof result !== "number" || !Number.isFinite(result)) {
          throw new Error("The derivative isn't a valid number.");
        }
        return result;
      },
    };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "The derivative can't be calculated.",
    };
  }
}

export type ZeroCrossing = { x: number; y: number };

/**
 * Interpolasi linear titik akar (y=0) antar sample point yang bertanda
 * beda -- dipakai baik utk akar fungsi asli (roots) maupun akar turunan
 * (titik kritis). `points` HARUS urut menaik berdasarkan "x" (sesuai
 * urutan sampling curveData di parametric-chart).
 */
export function findZeroCrossings(points: Array<{ x: number; y: number | null }>): ZeroCrossing[] {
  const crossings: ZeroCrossing[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a.y === null || b.y === null) continue;
    if (a.y === 0) {
      crossings.push({ x: a.x, y: 0 });
      continue;
    }
    if (a.y * b.y < 0) {
      const t = a.y / (a.y - b.y);
      crossings.push({ x: a.x + t * (b.x - a.x), y: 0 });
    }
  }
  return crossings;
}
