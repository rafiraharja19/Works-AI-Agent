import assert from "node:assert/strict";
import { test } from "node:test";
import { compileModel, defaultInputs, evaluateModel, setInputSeries, setInputUnit, setInputValue, toBase, unitChoices } from "../src/lib/calc/engine.ts";
import { formatCalcNumber, formatWithUnit, isIncompleteCalcInput, parseCalcInput, sanitizeCalcInput } from "../src/lib/calc/format.ts";
import { parseCalcModel, stripCalcFence, validateCalcModel } from "../src/lib/calc/parse.ts";
import type { CalcModel } from "../src/lib/calc/types.ts";

const RAW = {
  variables: [
    { id: "m", symbol: "m", label: "Massa", value: 2, unit: "kg", units: [{ symbol: "g", factor: 0.001 }] },
    { id: "v", symbol: "v", label: "Kecepatan", value: 3, unit: "m/s", units: [{ symbol: "km/h", factor: 1 / 3.6 }] },
    { id: "ek", symbol: "E_k", label: "Energi kinetik", value: 9, unit: "J" },
    { id: "t", symbol: "T", label: "Suhu", value: 25, unit: "°C", units: [{ symbol: "K", factor: 1, offset: -273.15 }] },
    { id: "p", symbol: "p", label: "Momentum", value: null, unit: "kg m/s" },
  ],
  equations: [
    { id: "e1", target: "ek", expr: "0.5*m*v^2", latex: "@{ek} = \\frac{1}{2}@{m}@{v}^{2}" },
    { id: "e2", target: "p", expr: "m*v + ek*0", latex: "@{p} = @{m}@{v}" },
  ],
};

function model(): CalcModel {
  const result = validateCalcModel(structuredClone(RAW));
  assert.ok(result.ok, result.ok ? "" : result.reason);
  return result.model;
}

function compiled(m = model()) {
  const result = compileModel(m);
  assert.ok(result.ok, result.ok ? "" : result.reason);
  return result.compiled;
}

await test("validateCalcModel menormalkan dan membuang nilai awal variabel hasil", () => {
  const m = model();
  assert.equal(m.variables.find((v) => v.id === "ek")!.value, null);
  assert.equal(m.variables.find((v) => v.id === "m")!.units[0].offset, 0);
});

await test("validateCalcModel menolak bentuk, ekspresi, latex, dan siklus yang tidak aman", () => {
  const bad = (patch: (raw: typeof RAW) => void) => {
    const raw = structuredClone(RAW);
    patch(raw);
    assert.equal(validateCalcModel(raw).ok, false);
  };
  bad((r) => (r.equations[0].expr = "__import__('os')"));
  bad((r) => (r.equations[0].expr = "m; v"));
  bad((r) => (r.equations[0].expr = "evaluate(m)"));
  bad((r) => (r.equations[0].target = "zzz"));
  bad((r) => (r.equations[0].expr = "ek*2"));
  bad((r) => (r.equations[0].latex = "\\href{x}{@{ek}}"));
  bad((r) => (r.equations[0].latex = "\\htmlData{var=ek}{x}"));
  bad((r) => (r.equations[0].latex = "@{nope}"));
  bad((r) => (r.variables[0].id = "sin"));
  bad((r) => (r.variables[0].id = "M"));
  bad((r) => r.variables.push({ ...r.variables[0] }));
  bad((r) => (r.equations[1].target = "ek"));
  assert.equal(
    validateCalcModel({
      variables: [
        { id: "a", symbol: "a", value: null },
        { id: "b", symbol: "b", value: null },
      ],
      equations: [
        { id: "e1", target: "a", expr: "b+1", latex: "@{a}" },
        { id: "e2", target: "b", expr: "a+1", latex: "@{b}" },
      ],
    }).ok,
    false,
  );
});

await test("parseCalcModel membaca blok calc, dan stripCalcFence membuangnya", () => {
  const text = `Rumus:\n\n[[calc:e1]]\n\n\`\`\`calc\n${JSON.stringify(RAW)}\n\`\`\`\n`;
  assert.equal(parseCalcModel("tanpa blok"), null);
  const parsed = parseCalcModel(text);
  assert.ok(parsed && parsed.ok);
  assert.equal(parseCalcModel("```calc\n{bukan json}\n```")?.ok, false);
  assert.ok(!stripCalcFence(text).includes("```calc"));
  assert.ok(stripCalcFence(text).includes("[[calc:e1]]"));
});

await test("evaluateModel menghitung berlapis dan hasil awal sesuai model", () => {
  const c = compiled();
  const results = evaluateModel(c, defaultInputs(c.model));
  assert.equal(results.ek.status, "ok");
  assert.equal(results.ek.display, 9);
  assert.equal(results.p.display, 6);
});

await test("mengubah masukan pertama memperbarui persamaan turunannya", () => {
  const c = compiled();
  let inputs = setInputValue(defaultInputs(c.model), "v", 4);
  const results = evaluateModel(c, inputs);
  assert.equal(results.ek.display, 16);
  assert.equal(results.p.display, 8);
  inputs = setInputValue(inputs, "m", 10);
  assert.equal(evaluateModel(c, inputs).ek.display, 80);
});

await test("masukan kosong membuat hasil yang bergantung berstatus missing", () => {
  const c = compiled();
  const results = evaluateModel(c, setInputValue(defaultInputs(c.model), "m", null));
  assert.equal(results.ek.status, "missing");
  assert.deepEqual(results.ek.missing, ["m"]);
  assert.equal(results.p.status, "missing");
  assert.equal(results.v.status, "ok");
});

await test("ganti satuan mempertahankan besaran fisik dan hasil tetap benar", () => {
  const c = compiled();
  let inputs = setInputUnit(c.model, defaultInputs(c.model), "m", "g");
  assert.equal(inputs.m.value, 2000);
  assert.equal(evaluateModel(c, inputs).ek.display, 9);
  inputs = setInputValue(inputs, "m", 500);
  assert.equal(evaluateModel(c, inputs).ek.display, 2.25);
  inputs = setInputUnit(c.model, inputs, "v", "km/h");
  assert.ok(Math.abs(inputs.v.value! - 10.8) < 1e-9);
  assert.ok(Math.abs(evaluateModel(c, inputs).ek.display! - 2.25) < 1e-9);
});

await test("satuan hasil bisa dipilih dan offset suhu dikonversi", () => {
  const m = model();
  const t = m.variables.find((v) => v.id === "t")!;
  assert.equal(toBase(t, 0, "K"), -273.15);
  assert.deepEqual(unitChoices(t), ["°C", "K"]);
  const c = compiled(m);
  const withUnit = setInputUnit(m, defaultInputs(m), "ek", "J");
  assert.equal(evaluateModel(c, withUnit).ek.display, 9);
  assert.equal(setInputUnit(m, defaultInputs(m), "ek", "tidak-ada").ek.unit, "J");
});

await test("pembagian nol menghasilkan status error dan menular ke turunan", () => {
  const r = validateCalcModel({
    variables: [
      { id: "a", symbol: "a", value: 1 },
      { id: "b", symbol: "b", value: 0 },
      { id: "c", symbol: "c", value: null },
      { id: "d", symbol: "d", value: null },
    ],
    equations: [
      { id: "e1", target: "c", expr: "a/b", latex: "@{c}=@{a}/@{b}" },
      { id: "e2", target: "d", expr: "c+1", latex: "@{d}=@{c}+1" },
    ],
  });
  assert.ok(r.ok);
  const c = compiled(r.model);
  const results = evaluateModel(c, defaultInputs(c.model));
  assert.equal(results.c.status, "error");
  assert.equal(results.d.status, "error");
});

await test("urutan persamaan di model tidak penting (urut topologis)", () => {
  const raw = structuredClone(RAW);
  raw.equations.reverse();
  const r = validateCalcModel(raw);
  assert.ok(r.ok);
  const c = compiled(r.model);
  assert.equal(c.order[0].target, "ek");
  assert.equal(evaluateModel(c, defaultInputs(c.model)).p.display, 6);
});

await test("formatCalcNumber dan parseCalcInput", () => {
  assert.equal(formatCalcNumber(0), "0");
  assert.equal(formatCalcNumber(2.25), "2,25");
  assert.equal(formatCalcNumber(1234567.891), "1.234.567,89"); // bagian bulat tidak dibulatkan (uang)
  assert.equal(formatCalcNumber(1 / 3), "0,333333");
  assert.equal(formatCalcNumber(0.00001234), "1,234 × 10^-5");
  assert.equal(formatCalcNumber(12345678901), "12.345.678.901");
  assert.equal(formatCalcNumber(1.5e16), "1,5 × 10^16");
  assert.equal(formatCalcNumber(-1000), "-1.000");
  assert.equal(formatCalcNumber(232.9200067), "232,92");
  assert.equal(formatCalcNumber(3.60555127), "3,60555");
  assert.equal(formatWithUnit(1234567, "Rp"), "Rp 1.234.567");
  assert.equal(formatWithUnit(9, "J"), "9 J");
  assert.equal(formatWithUnit(9, null), "9");
  assert.equal(formatCalcNumber(NaN), "—");
  assert.equal(parseCalcInput("1,5"), 1.5);
  assert.equal(parseCalcInput("1.5"), 1.5);
  assert.equal(parseCalcInput("1.234,5"), 1234.5);
  assert.equal(parseCalcInput(" -3 "), -3);
  assert.equal(parseCalcInput("2e3"), 2000);
  for (const bad of ["", "abc", "1,2,3", "1..2", "--1", "Infinity"]) assert.equal(parseCalcInput(bad), null, bad);
  assert.equal(sanitizeCalcInput("a1b2,3-4"), "1234"); // minus di tengah dibuang
  assert.equal(sanitizeCalcInput("-12.5"), "-12.5");
  assert.equal(sanitizeCalcInput("--3"), "-3");
  assert.equal(sanitizeCalcInput("-"), "-");
  assert.equal(isIncompleteCalcInput("-"), true);
  assert.equal(isIncompleteCalcInput("."), true);
  assert.equal(isIncompleteCalcInput("-.5"), false);
  assert.equal(sanitizeCalcInput("1.2.3"), "1.23");
  assert.equal(sanitizeCalcInput("40.5"), "40.5");
  assert.equal(sanitizeCalcInput("abc"), "");
});

await test("transformCalcText: token menjadi fence/tautan, blok calc dibuang, status unavailable membuang token", async () => {
  const { transformCalcText, valueIdFromHref } = await import("../src/lib/calc/tokens.ts");
  const text = 'Energi:\n\n[[calc:e1]]\n\nHasilnya [[val:ek]] joule.\n\n```calc\n{"variables":[]}\n```';
  const ready = transformCalcText(text, "ready");
  assert.ok(ready.includes("```calc-equation\ne1\n```"));
  assert.ok(ready.includes("[…](#calc-val-ek)"));
  assert.ok(!ready.includes('{"variables"'));
  const gone = transformCalcText(text, "unavailable");
  assert.ok(!gone.includes("[[") && !gone.includes("calc-equation") && !gone.includes('{"variables"'));
  assert.ok(gone.includes("Hasilnya  joule."));
  assert.equal(transformCalcText("teks biasa", "ready"), "teks biasa");
  assert.equal(transformCalcText(ready, "ready"), ready); // idempoten
  assert.equal(valueIdFromHref("#calc-val-ek"), "ek");
  assert.equal(valueIdFromHref("#calc-val-"), null);
  assert.equal(valueIdFromHref("#calc-val-a b"), null);
  assert.equal(valueIdFromHref("https://x.id"), null);
  assert.equal(valueIdFromHref(undefined), null);
});

await test("transformCalcText saat streaming: blok belum tertutup dan token separuh disembunyikan", async () => {
  const { transformCalcText } = await import("../src/lib/calc/tokens.ts");
  assert.equal(transformCalcText('Awal\n\n```calc\n{"variables":[{"id":"m"', "pending"), "Awal\n\n");
  assert.equal(transformCalcText("Rumus [[calc:e", "pending"), "Rumus ");
  assert.equal(transformCalcText("Rumus [[", "pending"), "Rumus ");
  assert.equal(transformCalcText("Nilai [[val:ek]]", "pending"), "Nilai […](#calc-val-ek)");
  assert.equal(transformCalcText("Daftar [[1]] sitasi", "pending"), "Daftar [[1]] sitasi");
});

await test("transformCalcText membuang satuan ganda tepat setelah token nilai, tanpa menyentuh kata lain", async () => {
  const { transformCalcText } = await import("../src/lib/calc/tokens.ts");
  const units = { ek: ["J", "kJ"], p: ["kg m/s"], v: ["m/s"] };
  const text = "Energinya [[val:ek]] J dan momentumnya [[val:p]] kg m/s, kecepatan [[val:v]]m/s. Juga [[val:ek]] Joule dan [[val:ek]]kJ.";
  const out = transformCalcText(text, "ready", units);
  assert.ok(out.includes("Energinya […](#calc-val-ek) dan"), out);
  assert.ok(out.includes("momentumnya […](#calc-val-p),"), out);
  assert.ok(out.includes("kecepatan […](#calc-val-v)."), out);
  assert.ok(out.includes("[…](#calc-val-ek) Joule"), out); // "J" diikuti huruf: kata lain, dibiarkan
  assert.ok(out.endsWith("[…](#calc-val-ek)."), out);
  assert.equal(transformCalcText("[[val:ek]] J", "ready"), "[…](#calc-val-ek) J"); // tanpa peta satuan: tidak diubah
});

await test("token [[val:id|nilai]] membawa teks cadangan: tampil di tautan, dan tidak hilang saat tak tersedia", async () => {
  const { transformCalcText } = await import("../src/lib/calc/tokens.ts");
  const text = "NPV-nya [[val:npv|Rp 232,92]] juta.\n\n[[calc:e1]]";
  assert.ok(transformCalcText(text, "ready").includes("[Rp 232,92](#calc-val-npv)"));
  assert.ok(transformCalcText(text, "pending").includes("[Rp 232,92](#calc-val-npv)"));
  const gone = transformCalcText(text, "unavailable");
  assert.ok(gone.includes("NPV-nya Rp 232,92 juta."), gone);
  assert.ok(!gone.includes("[["));
  assert.equal(transformCalcText("Nilai [[val:ek|9 J", "pending"), "Nilai ");
  assert.equal(transformCalcText("Nilai [[val:ek|9 J]]", "pending"), "Nilai [9 J](#calc-val-ek)");
  // satuan ganda setelah token berteks cadangan tetap dibuang
  assert.ok(transformCalcText("[[val:ek|9 J]] J.", "ready", { ek: ["J"] }).startsWith("[9 J](#calc-val-ek)."));
});

await test("batas model Calc v2: 24 variabel, 16 persamaan, ekspresi 400 karakter, unit kosong = tanpa satuan", () => {
  const variables = Array.from({ length: 14 }, (_, i) => ({ id: `c${i}`, symbol: `C_${i}`, label: `C${i}`, value: i === 0 ? null : 1, unit: "" }));
  const sum = variables.slice(1).map((v) => v.id).join("+");
  const ok = validateCalcModel({ variables, equations: [{ id: "e1", target: "c0", expr: sum, latex: "@{c0}=@{c1}" }] });
  assert.ok(ok.ok, JSON.stringify(ok));
  assert.equal(ok.ok && ok.model.variables[1].unit, null);
  const long = "c1+".repeat(120) + "c2"; // 362 karakter: di atas 200, di bawah 400
  assert.ok(validateCalcModel({ variables, equations: [{ id: "e1", target: "c0", expr: long, latex: "@{c0}" }] }).ok);
  const tooLong = "c1+".repeat(140) + "c2"; // > 400
  assert.equal(validateCalcModel({ variables, equations: [{ id: "e1", target: "c0", expr: tooLong, latex: "@{c0}" }] }).ok, false);
  const many = Array.from({ length: 25 }, (_, i) => ({ id: `v${i}`, symbol: `v${i}`, label: "", value: 1 }));
  assert.equal(validateCalcModel({ variables: many, equations: [{ id: "e1", target: "v0", expr: "v1", latex: "@{v0}" }] }).ok, false);
});

await test("plainCalcText: tanpa blok calc/token; angka dari model, rumus jadi $$, TTS membuang rumus", async () => {
  const { plainCalcText } = await import("../src/lib/calc/plain.ts");
  const model = {
    variables: [
      { id: "m", symbol: "m", label: "Massa", value: 2, unit: "kg" },
      { id: "v", symbol: "v", label: "Kecepatan", value: 3, unit: "m/s" },
      { id: "ek", symbol: "E_k", label: "Energi", value: null, unit: "J" },
    ],
    equations: [{ id: "e1", target: "ek", expr: "0.5*m*v^2", latex: "@{ek}=\frac{1}{2}@{m}@{v}^{2}" }],
  };
  const text = `Energi [[val:ek|0 J]].\n\n[[calc:e1]]\n\n\`\`\`calc\n${JSON.stringify(model)}\n\`\`\``;
  const copy = plainCalcText(text);
  assert.ok(copy.includes("Energi 9 J."), copy);
  assert.ok(copy.includes("$$E_k=\frac{1}{2}mv^{2}$$"), copy);
  assert.ok(!copy.includes("```calc") && !copy.includes("[["), copy);
  const speech = plainCalcText(text, { equations: "omit" });
  assert.ok(!speech.includes("$$") && speech.includes("Energi 9 J."), speech);
  assert.equal(plainCalcText("Tanpa token"), "Tanpa token");
  // model tidak valid: teks cadangan dipertahankan, token dibuang
  assert.equal(plainCalcText("Hasil [[val:x|5 m]] dan [[calc:e9]]"), "Hasil 5 m dan");
});

await test("fungsi spreadsheet Calc v2 (2a): nilai golden sama dengan Backend/ai/test_calc_functions.py", async () => {
  const { compileSafeExpression } = await import("../src/lib/safe-math.ts");
  const { CALC_FUNCTIONS } = await import("../src/lib/calc/functions.ts");
  const run = (expr: string) => {
    const compiled = compileSafeExpression(expr, [], 400, CALC_FUNCTIONS);
    assert.ok(compiled.ok, expr);
    return compiled.evaluate({});
  };
  const golden: Array<[string, number]> = [
    ["NPV(0.1,-1000,300,400,400,300,200)", 232.92000670595007],
    ["PMT(0.01,120,500000000)", 7173547.420129366],
    ["PMT(0,10,1000)", 100],
    ["FV(0.05,10,1000)", 1628.894626777442],
    ["PV(0.05,10,1628.894626777442)", 1000],
    ["FACT(5)", 120],
    ["FACT(0)", 1],
    ["NCR(5,2)", 10],
    ["NPR(5,2)", 20],
    ["NCR(10,0)", 1],
    ["FACT(3)+NCR(4,2)*2", 18],
  ];
  for (const [expr, expected] of golden) {
    const value = run(expr);
    assert.ok(Math.abs(value - expected) <= Math.abs(expected) * 1e-12 + 1e-12, `${expr} -> ${value}`);
  }
  for (const expr of ["FACT(171)", "FACT(-1)", "FACT(2.5)", "NCR(3,5)", "NPR(3,-1)", "NPV(-1,100)", "NPV(0.1)", "PMT(0.1,0,100)", "FV(-2,3,100)"]) {
    assert.throws(() => run(expr), undefined, expr);
  }
  // Grafik (tanpa fungsi tambahan) tetap menolak nama baru; fungsi lain di luar whitelist juga ditolak.
  assert.equal(compileSafeExpression("NPV(x,1)", ["x"]).ok, false);
  assert.equal(compileSafeExpression("EVAL(1)", [], 400, CALC_FUNCTIONS).ok, false);
  assert.equal(compileSafeExpression("npv(1,2)", [], 400, CALC_FUNCTIONS).ok, false);
});

await test("model calc memakai fungsi baru end-to-end (NPV lima periode)", () => {
  const raw = {
    variables: [
      { id: "i0", symbol: "I_0", label: "Investasi", value: -1000, unit: "Rp" },
      { id: "c1", symbol: "C_1", label: "CF1", value: 300 },
      { id: "c2", symbol: "C_2", label: "CF2", value: 400 },
      { id: "c3", symbol: "C_3", label: "CF3", value: 400 },
      { id: "c4", symbol: "C_4", label: "CF4", value: 300 },
      { id: "c5", symbol: "C_5", label: "CF5", value: 200 },
      { id: "r", symbol: "r", label: "Diskonto", value: 10, unit: "%" },
      { id: "npv", symbol: "NPV", label: "NPV", value: null, unit: "Rp" },
    ],
    equations: [{ id: "e1", target: "npv", expr: "NPV(r/100, i0, c1, c2, c3, c4, c5)", latex: "@{npv}=@{i0}+@{c1}" }],
  };
  const parsed = validateCalcModel(raw);
  assert.ok(parsed.ok, JSON.stringify(parsed));
  const c = compiled(parsed.model);
  const results = evaluateModel(c, defaultInputs(c.model));
  assert.ok(Math.abs((results.npv.display ?? 0) - 232.92000670595007) < 1e-9);
});

await test("deret dan statistik Calc v2 (2b): nilai golden sama dengan Backend/ai/test_calc_functions.py", async () => {
  const { compileSafeExpression } = await import("../src/lib/safe-math.ts");
  const { CALC_FUNCTIONS } = await import("../src/lib/calc/functions.ts");
  const scope: Record<string, number[]> = {
    x: [2, 4, 9],
    y: [1, 2, 3],
    cf: [-1000, 300, 400, 400, 300, 200],
    a: [1, 0, 0],
    b: [0, 1, 0],
    one: [5],
    pos: [100, 200],
    w: [1, 2],
  };
  const names = Object.keys(scope);
  const run = (expr: string) => {
    const compiled = compileSafeExpression(expr, names, 400, CALC_FUNCTIONS, { elementwise: true });
    assert.ok(compiled.ok, `${expr}: ${compiled.ok ? "" : compiled.reason}`);
    return compiled.evaluate(scope);
  };
  const golden: Array<[string, number]> = [
    ["IRR(cf)", 0.1925079322936697],
    ["IRR(-1000,300,400,400,300,200)", 0.1925079322936697],
    ["NPV(0.1,cf)", 232.92000670595007],
    ["NPV(0.1,-1000,x)", -988.1141998497369],
    ["SUM(x)", 15],
    ["MEAN(x)", 5],
    ["MEDIAN(x)", 4],
    ["MEDIAN(cf)", 300],
    ["COUNT(x)", 3],
    ["MIN(x)", 2],
    ["MAX(x)", 9],
    ["STD(x)", 3.605551275463989],
    ["STDP(x)", 2.943920288775949],
    ["VAR(x)", 13],
    ["VARP(x)", 8.666666666666666],
    ["AT(x,2)", 4],
    ["DOT(x,y)", 37],
    ["NORM(y)", 3.7416573867739413],
    ["CROSS(a,b,3)", 1],
    ["SUM(x^2)", 101],
    ["SUM((x-MEAN(x))^2)", 26],
    ["sqrt(SUM((x-MEAN(x))^2)/(COUNT(x)-1))", 3.605551275463989],
    ["SUM(x*y)", 37],
    ["SUM(sqrt(x))", 6.414213562373095],
    ["MAX(x/y)", 3],
    ["SUM(-x)", -15],
  ];
  for (const [expr, expected] of golden) {
    const value = run(expr);
    assert.ok(Math.abs(value - expected) <= Math.abs(expected) * 1e-9 + 1e-12, `${expr} -> ${value} (harus ${expected})`);
  }
  for (const expr of [
    "STD(one)", "VAR(one)", "SUM(5)", "AT(x,0)", "AT(x,4)", "AT(x,1.5)", "DOT(x,w)", "CROSS(w,y,1)", "CROSS(a,b,4)",
    "IRR(pos)", "IRR(100)", "x", "x+w", "FACT(x)", "NORM(5)",
  ]) {
    assert.throws(() => run(expr), undefined, expr);
  }
});

await test("model berderet end-to-end: parse, evaluasi, ubah deret, satuan, target deret ditolak", () => {
  const raw = {
    variables: [
      { id: "cf", symbol: "CF", label: "Arus kas", unit: "Rp", values: [-1000, 300, 400, 400, 300, 200], units: [{ symbol: "juta", factor: 1000000 }] },
      { id: "r", symbol: "r", label: "Diskonto", value: 10, unit: "%" },
      { id: "npv", symbol: "NPV", label: "NPV", value: null, unit: "Rp" },
      { id: "irr", symbol: "IRR", label: "IRR", value: null },
    ],
    equations: [
      { id: "e1", target: "npv", expr: "NPV(r/100, cf)", latex: "@{npv}=@{cf}+@{r}" },
      { id: "e2", target: "irr", expr: "IRR(cf)*100", latex: "@{irr}=@{cf}" },
    ],
  };
  const parsed = validateCalcModel(raw);
  assert.ok(parsed.ok, JSON.stringify(parsed));
  assert.equal(parsed.ok && parsed.model.variables[0].value, null);
  const c = compiled(parsed.model);
  let inputs = defaultInputs(c.model);
  let results = evaluateModel(c, inputs);
  assert.ok(Math.abs((results.npv.display ?? 0) - 232.92000670595007) < 1e-9);
  assert.ok(Math.abs((results.irr.display ?? 0) - 19.25079322936697) < 1e-9);
  inputs = setInputSeries(inputs, "cf", [-1000, 300, 400, 400, 300, null]);
  results = evaluateModel(c, inputs);
  assert.equal(results.cf.status, "missing");
  assert.equal(results.npv.status, "missing");
  inputs = setInputSeries(inputs, "cf", [-1000, 300, 400, 400, 300, 300]);
  results = evaluateModel(c, inputs);
  assert.ok((results.npv.display ?? 0) > 232.92);
  // ganti satuan mengonversi tiap elemen
  const converted = setInputUnit(c.model, defaultInputs(c.model), "cf", "juta");
  assert.deepEqual(converted.cf.values, [-0.001, 0.0003, 0.0004, 0.0004, 0.0003, 0.0002]);
  // deret tidak boleh jadi target; panjang > 30 ditolak; sel non-angka ditolak
  assert.equal(validateCalcModel({ ...raw, equations: [{ id: "e1", target: "cf", expr: "r", latex: "@{cf}=@{r}" }] }).ok, false);
  const long = { ...raw, variables: [{ ...raw.variables[0], values: Array.from({ length: 31 }, (_, i) => i) }, ...raw.variables.slice(1)] };
  assert.equal(validateCalcModel(long).ok, false);
  const bad = { ...raw, variables: [{ ...raw.variables[0], values: [1, "dua"] }, ...raw.variables.slice(1)] };
  assert.equal(validateCalcModel(bad).ok, false);
});

await test("matriks kecil Calc v2 (2c): DET TRACE MAT INV MATMUL SOLVE", async () => {
  const { compileSafeExpression } = await import("../src/lib/safe-math.ts");
  const { CALC_FUNCTIONS } = await import("../src/lib/calc/functions.ts");
  const scope: Record<string, unknown> = {
    m: [[1, 2], [3, 4]],
    a: [[2, 1], [1, 3]],
    b: [3, 5],
    s: [[1, 2], [2, 4]],
    t: [[1, 2, 3], [4, 5, 6]],
    big: [[2, 0, 0, 0], [0, 3, 0, 0], [0, 0, 4, 0], [0, 0, 0, 5]],
    one: [[7]],
  };
  const run = (expr: string) => {
    const compiled = compileSafeExpression(expr, Object.keys(scope), 400, CALC_FUNCTIONS, { elementwise: true });
    assert.ok(compiled.ok, expr);
    return compiled.evaluate(scope);
  };
  const golden: Array<[string, number]> = [
    ["DET(m)", -2], ["DET(big)", 120], ["DET(one)", 7], ["TRACE(m)", 5], ["MAT(m,2,1)", 3],
    ["INV(m,1,1)", -2], ["INV(m,1,2)", 1], ["INV(m,2,1)", 1.5], ["INV(m,2,2)", -0.5],
    ["MATMUL(m,m,1,1)", 7], ["MATMUL(m,m,2,2)", 22], ["MATMUL(m,t,2,3)", 6 * 3 + 0 + 0 + 0 + 0 - 6 * 3 + 3 * 3 + 4 * 6 - 3 * 3 - 6 * 3 + 6 * 3 - 9 + 9 - 6 * 3 + 6 * 3 + 0 + 0 + 1 * 0 + 6 * 4 - 24 - 9 + 9 - 6 * 3 + 6 * 3 + 42 - 6 * 3 + 6 * 3 - 36 - 6 * 3 + 6 * 3],
    ["SOLVE(a,b,1)", 0.8], ["SOLVE(a,b,2)", 1.4],
    ["SUM(m)", 10], ["MEAN(t)", 3.5], ["SUM(m*2)", 20], ["SUM(m^2)", 30], ["SUM(m+m)", 20], ["MAX(sqrt(t))", Math.sqrt(6)],
  ];
  for (const [expr, expected] of golden) {
    if (expr.startsWith("MATMUL(m,t")) continue; // produk 2x2 · 2x3 dikunci pada ekspresi di bawah
    const value = run(expr);
    assert.ok(Math.abs(value - expected) <= Math.abs(expected) * 1e-9 + 1e-9, `${expr} -> ${value} (harus ${expected})`);
  }
  // [[1,2],[3,4]] · [[1,2,3],[4,5,6]] = [[9,12,15],[19,26,33]]
  assert.equal(Math.round(run("MATMUL(m,t,1,1)")), 9);
  assert.equal(Math.round(run("MATMUL(m,t,2,3)")), 33);
  assert.equal(run("DET(s)"), 0); // determinan matriks singular = 0, bukan galat
  for (const expr of ["INV(s,1,1)", "SOLVE(s,b,1)", "DET(t)", "TRACE(t)", "MAT(m,3,1)", "MAT(m,1,0)", "MATMUL(t,m,1,1)", "SOLVE(a,w,1)", "AT(m,1)", "DOT(m,m)", "m"]) {
    assert.throws(() => run(expr), undefined, expr);
  }
});

await test("model matriks end-to-end: shape divalidasi, nilai matriks diubah lewat setInputSeries", () => {
  const raw = {
    variables: [
      { id: "m", symbol: "M", label: "Matriks", values: [1, 2, 3, 4], shape: [2, 2] },
      { id: "d", symbol: "d", label: "Determinan", value: null },
      { id: "i11", symbol: "i", label: "Invers (1,1)", value: null },
    ],
    equations: [
      { id: "e1", target: "d", expr: "DET(m)", latex: "@{d}=@{m}" },
      { id: "e2", target: "i11", expr: "INV(m,1,1)", latex: "@{i11}=@{m}" },
    ],
  };
  const parsed = validateCalcModel(raw);
  assert.ok(parsed.ok, JSON.stringify(parsed));
  assert.deepEqual(parsed.ok && parsed.model.variables[0].shape, [2, 2]);
  const c = compiled(parsed.model);
  let inputs = defaultInputs(c.model);
  let results = evaluateModel(c, inputs);
  assert.ok(Math.abs((results.d.display ?? 0) + 2) < 1e-9);
  assert.ok(Math.abs((results.i11.display ?? 0) + 2) < 1e-9);
  inputs = setInputSeries(inputs, "m", [2, 0, 0, 2]);
  results = evaluateModel(c, inputs);
  assert.ok(Math.abs((results.d.display ?? 0) - 4) < 1e-9);
  inputs = setInputSeries(inputs, "m", [1, 2, 2, 4]);
  results = evaluateModel(c, inputs);
  assert.equal(results.d.display, 0);
  assert.equal(results.i11.status, "error"); // singular
  for (const shape of [[2, 3], [5, 1], [0, 4], [2], "2x2"]) {
    const bad = { ...raw, variables: [{ ...raw.variables[0], shape }, ...raw.variables.slice(1)] };
    assert.equal(validateCalcModel(bad).ok, false, JSON.stringify(shape));
  }
  assert.equal(validateCalcModel({ ...raw, variables: [{ id: "m", symbol: "M", label: "x", value: 1, shape: [1, 1] }, ...raw.variables.slice(1)] }).ok, false);
});

await test("kalkulus numerik Calc v2 (2c): INTEG dan DERIV lewat id variabel, tanpa bersarang", () => {
  const model = (expr: string, extra: object[] = []) => ({
    variables: [
      { id: "x", symbol: "x", label: "x", value: 3 },
      { id: "fx", symbol: "f", label: "f(x)", value: null },
      { id: "res", symbol: "R", label: "Hasil", value: null },
      { id: "g", symbol: "g", label: "g", value: null },
      { id: "k", symbol: "k", label: "k", value: 2 },
    ],
    equations: [
      { id: "e1", target: "fx", expr: "k*x^2", latex: "@{fx}=@{k}@{x}" },
      { id: "e2", target: "res", expr, latex: "@{res}=@{fx}" },
      ...extra,
    ],
  });
  const run = (expr: string, extra: object[] = []) => {
    const parsed = validateCalcModel(model(expr, extra));
    assert.ok(parsed.ok, `${expr}: ${JSON.stringify(parsed)}`);
    const c = compiled(parsed.model);
    return evaluateModel(c, defaultInputs(c.model)).res;
  };
  // fx = 2x^2: integral 0..3 = 18; turunan di x=3 = 12; batas terbalik = -18; ikut berubah saat k atau x diubah
  assert.ok(Math.abs((run("INTEG(fx, x, 0, 3)").display ?? 0) - 18) < 1e-9);
  assert.ok(Math.abs((run("DERIV(fx, x)").display ?? 0) - 12) < 1e-6);
  assert.ok(Math.abs((run("INTEG(fx, x, 3, 0)").display ?? 0) + 18) < 1e-9);
  assert.ok(Math.abs((run("INTEG(fx, x, 0, k+1)*2").display ?? 0) - 36) < 1e-9);
  const parsed = validateCalcModel(model("DERIV(fx, x)"));
  assert.ok(parsed.ok);
  const c = compiled(parsed.model);
  const changed = evaluateModel(c, setInputValue(defaultInputs(c.model), "x", 5));
  assert.ok(Math.abs((changed.res.display ?? 0) - 20) < 1e-6);
  const kChanged = evaluateModel(c, setInputValue(defaultInputs(c.model), "k", 1));
  assert.ok(Math.abs((kChanged.res.display ?? 0) - 6) < 1e-6);
  // galat: fx bukan hasil, x bukan masukan, argumen bukan id, bersarang
  for (const expr of ["INTEG(x, x, 0, 3)", "DERIV(fx, fx)", "INTEG(2, x, 0, 3)", "DERIV(fx)", "INTEG(fx, x, 0)"]) {
    assert.equal(run(expr).status, "error", expr);
  }
  const nested = run("INTEG(g, x, 0, 3)", [{ id: "e3", target: "g", expr: "DERIV(fx, x)", latex: "@{g}=@{x}" }]);
  assert.equal(nested.status, "error");
});

await test("token nilai di dalam rumus $...$ memakai teks cadangan (bukan sintaks tautan mentah)", async () => {
  const { transformCalcText } = await import("../src/lib/calc/tokens.ts");
  const text = "Maka $x_1 = [[val:x1|0,8]]$ dan $$y = [[val:y]]$$ serta [[val:x1|0,8]] di kalimat.";
  const out = transformCalcText(text, "ready");
  assert.ok(out.includes("$x_1 = 0,8$"), out);
  assert.ok(out.includes("$$y = ?$$"), out);
  assert.ok(out.includes("[0,8](#calc-val-x1) di kalimat"), out);
});

await test("token rumus yang dibungkus $$...$$ oleh model dibuka pembungkusnya (rumus tetap interaktif)", async () => {
  const { transformCalcText } = await import("../src/lib/calc/tokens.ts");
  const { plainCalcText } = await import("../src/lib/calc/plain.ts");
  const out = transformCalcText("Awal:\n\n$$[[calc:fx]] $$\n\nLalu $ [[calc:e2]] $ selesai.", "ready");
  assert.ok(out.includes("```calc-equation\nfx\n```") && out.includes("```calc-equation\ne2\n```"), out);
  assert.ok(!out.includes("$$") && !out.includes("$ "), out);
  assert.ok(!plainCalcText("Awal $$[[calc:fx]]$$ akhir").includes("$$"));
});

await test("substitusi hidup: rumus dengan angka terkini, hasil + satuan, negatif dalam tanda kurung", async () => {
  const { substitutionLatex, latexNumber } = await import("../src/lib/calc/substitution.ts");
  const parsed = validateCalcModel({
    variables: [
      { id: "m", symbol: "m", label: "Massa", value: 2, unit: "kg" },
      { id: "v", symbol: "v", label: "Kecepatan", value: 3, unit: "m/s" },
      { id: "ek", symbol: "E_k", label: "Energi", value: null, unit: "J" },
      { id: "u", symbol: "u", label: "Pokok", value: -1500, unit: "Rp" },
      { id: "w", symbol: "w", label: "Hasil", value: null, unit: "Rp" },
      { id: "cf", symbol: "C", label: "Deret", values: [1, 2, 3] },
      { id: "s", symbol: "s", label: "Jumlah", value: null },
    ],
    equations: [
      { id: "e1", target: "ek", expr: "0.5*m*v^2", latex: "@{ek} = \\frac{1}{2}\\,@{m}\\,@{v}^{2}" },
      { id: "e2", target: "w", expr: "u*2", latex: "@{w} = 2\\cdot @{u}" },
      { id: "e3", target: "s", expr: "SUM(cf)", latex: "@{s} = \\sum @{cf}" },
    ],
  });
  assert.ok(parsed.ok, JSON.stringify(parsed));
  const c = compiled(parsed.model);
  let inputs = defaultInputs(c.model);
  let results = evaluateModel(c, inputs);
  const sub = (id: string) => substitutionLatex(c.model.equations.find((e) => e.id === id)!, c.model, inputs, results);
  assert.equal(sub("e1"), "\\;=\\;\\frac{1}{2}\\,{2}\\,{3}^{2}\\;=\\;9\\,\\text{J}");
  assert.equal(sub("e2"), "\\;=\\;2\\cdot {\\left(-1\\,500\\right)}\\;=\\;\\text{Rp}\\,-3\\,000");
  assert.equal(sub("e3"), "\\;=\\;\\sum C\\;=\\;6"); // deret tidak diganti angka
  inputs = setInputValue(inputs, "v", 4);
  results = evaluateModel(c, inputs);
  assert.equal(sub("e1"), "\\;=\\;\\frac{1}{2}\\,{2}\\,{4}^{2}\\;=\\;16\\,\\text{J}"); // ikut berubah
  inputs = setInputValue(inputs, "m", null);
  results = evaluateModel(c, inputs);
  assert.equal(sub("e1"), "\\;=\\;\\frac{1}{2}\\,m\\,{4}^{2}\\;=\\;\\text{—}"); // belum terisi: simbol dan tanda hubung
  // tanpa "=", sisi kiri bukan hasil, atau sisi kanan tanpa masukan: tidak ada baris substitusi
  const none = (latex: string) =>
    substitutionLatex({ id: "x", target: "ek", expr: "m", latex }, c.model, defaultInputs(c.model), results);
  assert.equal(none("@{ek}"), null);
  assert.equal(none("f(@{v}) = @{m}"), null);
  assert.equal(none("@{ek} = 5"), null);
  assert.equal(latexNumber(1234567.5), "1\\,234\\,567{,}5");
  assert.equal(latexNumber(1.5e16), "1{,}5 \\times 10^{16}");
});

await test("token grup [[calc:e1,e2,e3]] menjadi satu fence bertahap; token tunggal tetap bekerja", async () => {
  const { transformCalcText } = await import("../src/lib/calc/tokens.ts");
  const { plainCalcText } = await import("../src/lib/calc/plain.ts");
  const out = transformCalcText("Langkah:\n\n[[calc:e1, e2 ,e3]]\n\nLalu [[calc:e4]].", "ready");
  assert.ok(out.includes("```calc-equation\ne1,e2,e3\n```"), out);
  assert.ok(out.includes("```calc-equation\ne4\n```"), out);
  assert.equal(transformCalcText("$$ [[calc:e1,e2]] $$", "ready").includes("$$"), false);
  assert.ok(!transformCalcText("Teks [[calc:e1,e2]] akhir", "unavailable").includes("[["));
  const model = {
    variables: [
      { id: "a", symbol: "a", label: "A", value: 2 },
      { id: "b", symbol: "b", label: "B", value: null },
      { id: "c", symbol: "c", label: "C", value: null },
    ],
    equations: [
      { id: "e1", target: "b", expr: "a*2", latex: "@{b}=2@{a}" },
      { id: "e2", target: "c", expr: "b+1", latex: "@{c}=@{b}+1" },
    ],
  };
  const text = "Mulai\n\n[[calc:e1,e2]]\n\n```calc\n" + JSON.stringify(model) + "\n```";
  const copied = plainCalcText(text);
  assert.ok(copied.includes("$$b=2a$$") && copied.includes("$$c=b+1$$"), copied);
  assert.equal(plainCalcText(text, { equations: "omit" }), "Mulai");
});

await test("latex dengan backslash ganda dari model dinormalkan (rumus dan substitusi tampil)", async () => {
  const { normalizeLatex } = await import("../src/lib/calc/parse.ts");
  assert.equal(normalizeLatex("a = \\\\frac{1}{2} \\\\cos(\\\\theta^\\\\circ)"), "a = \\frac{1}{2} \\cos(\\theta^\\circ)");
  assert.equal(normalizeLatex("a \\\\ b"), "a \\\\ b"); // pemecah baris asli tidak berubah
  const parsed = validateCalcModel({
    variables: [
      { id: "v0", symbol: "v_0", label: "v", value: 20, unit: "m/s" },
      { id: "th", symbol: "\\theta", label: "t", value: 45 },
      { id: "vx", symbol: "v_x", label: "x", value: null, unit: "m/s" },
    ],
    equations: [{ id: "e1", target: "vx", expr: "v0*cos(th*pi/180)", latex: "@{vx} = @{v0} \\\\cos(@{th}^\\\\circ)" }],
  });
  assert.ok(parsed.ok);
  assert.equal(parsed.ok && parsed.model.equations[0].latex, "@{vx} = @{v0} \\cos(@{th}^\\circ)");
  const { default: katex } = await import("katex");
  const c = compiled(parsed.model);
  const inputs = defaultInputs(c.model);
  const { substitutionLatex } = await import("../src/lib/calc/substitution.ts");
  const latex = substitutionLatex(c.model.equations[0], c.model, inputs, evaluateModel(c, inputs));
  assert.ok(latex && katex.renderToString(latex, { displayMode: true, throwOnError: true, strict: "ignore" }).length > 0);
});

await test("solver balik: cari masukan agar hasil = tujuan (linear, eksponensial, satuan, tanpa akar, kosong)", async () => {
  const { solveForInput, solvableInputs } = await import("../src/lib/calc/solver.ts");
  const parsed = validateCalcModel({
    variables: [
      { id: "p", symbol: "P", label: "Pokok", value: 1000, unit: "Rp" },
      { id: "r", symbol: "r", label: "Bunga", value: 10, unit: "%" },
      { id: "n", symbol: "n", label: "Tahun", value: 5 },
      { id: "fv", symbol: "F", label: "Nilai akhir", value: null, unit: "Rp", units: [{ symbol: "juta", factor: 1000000, offset: 0 }] },
      { id: "z", symbol: "z", label: "Tak terkait", value: 7 },
      { id: "q", symbol: "q", label: "Kebalikan", value: null },
      { id: "t", symbol: "t", label: "Tak berakar", value: null },
    ],
    equations: [
      { id: "e1", target: "fv", expr: "p*(1+r/100)^n", latex: "@{fv}=@{p}(1+@{r})^{@{n}}" },
      { id: "e2", target: "q", expr: "1/z", latex: "@{q}=1/@{z}" },
      { id: "e3", target: "t", expr: "n^2+1", latex: "@{t}=@{n}^2+1" },
    ],
  });
  assert.ok(parsed.ok, JSON.stringify(parsed));
  const c = compiled(parsed.model);
  const inputs = defaultInputs(c.model);
  assert.deepEqual(solvableInputs(c, "fv"), ["p", "r", "n"]); // z tidak memengaruhi fv
  // lama menggandakan: n = ln2 / ln1.1 = 7.2725
  const doubling = solveForInput(c, inputs, { inputId: "n", targetId: "fv", goal: 2000 });
  assert.equal(doubling.status, "ok");
  assert.ok(doubling.status === "ok" && Math.abs(doubling.value - Math.log(2) / Math.log(1.1)) < 1e-6, JSON.stringify(doubling));
  // bunga yang dibutuhkan agar 1000 menjadi 1500 dalam 5 tahun: (1.5^(1/5)-1)*100 = 8.447%
  const rate = solveForInput(c, inputs, { inputId: "r", targetId: "fv", goal: 1500 });
  assert.ok(rate.status === "ok" && Math.abs(rate.value - (1.5 ** 0.2 - 1) * 100) < 1e-6, JSON.stringify(rate));
  // tujuan pada satuan hasil yang sedang tampil: 0,002 juta = Rp 2.000 -> pokok = 2000 / 1,1^5
  let converted = setInputUnit(c.model, inputs, "fv", "juta");
  const inMillions = solveForInput(c, converted, { inputId: "p", targetId: "fv", goal: 0.002 });
  assert.ok(inMillions.status === "ok" && Math.abs(inMillions.value - 2000 / 1.1 ** 5) < 1e-6, JSON.stringify(inMillions));
  // tidak ada akar: n^2 + 1 = 0, dan 1/z = 0 (loncatan, bukan akar)
  assert.equal(solveForInput(c, inputs, { inputId: "n", targetId: "t", goal: 0 }).status, "no-root");
  assert.equal(solveForInput(c, inputs, { inputId: "z", targetId: "q", goal: 0 }).status, "no-root");
  // masukan lain kosong -> missing; pasangan tidak sah -> invalid
  converted = setInputValue(inputs, "p", null);
  assert.equal(solveForInput(c, converted, { inputId: "n", targetId: "fv", goal: 2000 }).status, "missing");
  assert.equal(solveForInput(c, inputs, { inputId: "z", targetId: "fv", goal: 2000 }).status, "invalid");
  assert.equal(solveForInput(c, inputs, { inputId: "fv", targetId: "fv", goal: 1 }).status, "invalid");
  assert.equal(solveForInput(c, inputs, { inputId: "n", targetId: "fv", goal: Number.NaN }).status, "invalid");
});

await test("skenario model: validasi sama dengan backend, masukan skenario dihitung terpisah", async () => {
  const { scenarioInputs } = await import("../src/lib/calc/engine.ts");
  const base = {
    variables: [
      { id: "p", symbol: "P", label: "Pokok", value: 1000, unit: "Rp" },
      { id: "n", symbol: "n", label: "Periode", value: 5 },
      { id: "g", symbol: "g", label: "Tumbuh", value: 10, unit: "%" },
      { id: "hasil", symbol: "F", label: "Nilai akhir", value: null, unit: "Rp" },
    ],
    equations: [{ id: "e1", target: "hasil", expr: "p*(1+g/100)^n", latex: "@{hasil}=@{p}(1+@{g}/100)^{@{n}}" }],
  };
  const withScenarios = (scenarios: unknown) => validateCalcModel({ ...base, scenarios });
  const ok = withScenarios([{ id: "s1", label: "  Tenor   10 ", changes: [{ id: "n", value: 10 }, { id: "g", value: 8 }] }]);
  assert.ok(ok.ok);
  assert.deepEqual(ok.ok && ok.model.scenarios, [{ id: "s1", label: "Tenor 10", changes: [{ id: "n", value: 10 }, { id: "g", value: 8 }] }]);
  assert.equal(validateCalcModel(base).ok && "scenarios" in (validateCalcModel(base) as { model: object }).model, false);
  const bad: Record<string, unknown> = {
    hasil: [{ id: "s1", label: "x", changes: [{ id: "hasil", value: 1 }] }],
    unknown: [{ id: "s1", label: "x", changes: [{ id: "zzz", value: 1 }] }],
    notNumber: [{ id: "s1", label: "x", changes: [{ id: "n", value: "banyak" }] }],
    dupVariable: [{ id: "s1", label: "x", changes: [{ id: "n", value: 1 }, { id: "n", value: 2 }] }],
    dupId: [
      { id: "s1", label: "a", changes: [{ id: "n", value: 1 }] },
      { id: "s1", label: "b", changes: [{ id: "n", value: 2 }] },
    ],
    empty: [{ id: "s1", label: "x", changes: [] }],
    tooMany: Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, label: "x", changes: [{ id: "n", value: i }] })),
    notList: { id: "s1" },
  };
  for (const [name, scenarios] of Object.entries(bad)) {
    const result = withScenarios(scenarios); // skenario salah dibuang; model tetap valid
    assert.ok(result.ok, name);
    assert.equal(result.ok && "scenarios" in result.model, false, name);
  }
  assert.ok(ok.ok);
  const c = compiled(ok.model);
  const inputs = defaultInputs(c.model);
  const scenario = ok.model.scenarios![0];
  const alt = scenarioInputs(inputs, scenario);
  assert.ok(Math.abs((evaluateModel(c, inputs).hasil.display ?? 0) - 1000 * 1.1 ** 5) < 1e-6);
  assert.ok(Math.abs((evaluateModel(c, alt).hasil.display ?? 0) - 1000 * 1.08 ** 10) < 1e-6);
  assert.equal(inputs.n.value, 5); // skenario tidak mengubah masukan awal
});

await test("beberapa blok calc: blok VALID pertama dipakai (blok rusak dari model + hasil perbaikan server)", async () => {
  const { extractCalcFence } = await import("../src/lib/calc/parse.ts");
  const good = JSON.stringify({
    variables: [{ id: "a", symbol: "a", label: "A", value: 2 }, { id: "b", symbol: "b", label: "B" }],
    equations: [{ id: "e1", target: "b", expr: "a*2", latex: "@{b}=2@{a}" }],
  });
  const broken = '{"variables": [oops';
  const text = `Awal\n\n\`\`\`calc\n${broken}\n\`\`\`\n\nAkhir\n\n\`\`\`calc\n${good}\n\`\`\``;
  assert.equal(extractCalcFence(text), good);
  assert.equal(extractCalcFence(`\`\`\`calc\n${broken}\n\`\`\``), broken); // satu blok: apa adanya
  assert.equal(extractCalcFence("tanpa blok"), null);
  assert.ok(parseCalcModel(text)?.ok);
});

await test("solver: besaran tidak negatif dicari hanya di x >= 0; masukan negatif dicari dua arah", async () => {
  const { solveForInput } = await import("../src/lib/calc/solver.ts");
  const make = (x: number) => {
    const parsed = validateCalcModel({
      variables: [
        { id: "x", symbol: "x", label: "X", value: x },
        { id: "y", symbol: "y", label: "Y", value: null },
      ],
      equations: [{ id: "e1", target: "y", expr: "x-5", latex: "@{y}=@{x}-5" }],
    });
    assert.ok(parsed.ok);
    const c = compiled(parsed.model);
    return { c, inputs: defaultInputs(c.model) };
  };
  // y = x - 5, tujuan -10 => x = -5: ditolak bila x sekarang >= 0, ditemukan bila x sekarang negatif
  const positive = make(3);
  assert.equal(solveForInput(positive.c, positive.inputs, { inputId: "x", targetId: "y", goal: -10 }).status, "no-root");
  const negative = make(-2);
  const found = solveForInput(negative.c, negative.inputs, { inputId: "x", targetId: "y", goal: -10 });
  assert.ok(found.status === "ok" && Math.abs(found.value + 5) < 1e-9, JSON.stringify(found));
  // akar di x = 0 tercapai tepat
  const zero = solveForInput(positive.c, positive.inputs, { inputId: "x", targetId: "y", goal: -5 });
  assert.ok(zero.status === "ok" && Math.abs(zero.value) < 1e-9, JSON.stringify(zero));
  // akar positif tetap ditemukan
  const root = solveForInput(positive.c, positive.inputs, { inputId: "x", targetId: "y", goal: 100 });
  assert.ok(root.status === "ok" && Math.abs(root.value - 105) < 1e-9, JSON.stringify(root));
});

await test("sisa pembulatan jadi nol: 0,3 - (0,1 + 0,2) dan hasil kecil dari masukan besar; hasil sah tetap", () => {
  const run = (expr: string, a: number, b: number) => {
    const parsed = validateCalcModel({
      variables: [
        { id: "a", symbol: "a", label: "A", value: a },
        { id: "b", symbol: "b", label: "B", value: b },
        { id: "r", symbol: "r", label: "R", value: null },
      ],
      equations: [{ id: "e1", target: "r", expr, latex: "@{r}=@{a}@{b}" }],
    });
    assert.ok(parsed.ok);
    const c = compiled(parsed.model);
    return evaluateModel(c, defaultInputs(c.model)).r.display;
  };
  assert.equal(run("a-b", 0.3, 0.1 + 0.2), 0);
  assert.equal(run("a-b", 1_000_000.0000001, 1_000_000), 0); // 1e-7 dari masukan jutaan
  assert.ok(Math.abs((run("a-b", 0.5, 0.25) ?? 0) - 0.25) < 1e-12); // hasil sah tidak disentuh
  assert.ok(Math.abs((run("a*b", 1e-9, 1e-3) ?? 0) - 1e-12) < 1e-24); // hasil kecil yang sah (hasil kali) tetap
});

await test("sisa pembulatan jadi nol juga untuk masukan deret (NPV pada IRR)", () => {
  const parsed = validateCalcModel({
    variables: [
      { id: "cf", symbol: "C", label: "Arus kas", values: [-1000000, 300000, 400000, 500000, 600000], unit: "Rp" },
      { id: "r", symbol: "r", label: "Diskonto", value: 10, unit: "%" },
      { id: "npv", symbol: "N", label: "NPV", value: null, unit: "Rp" },
      { id: "irr", symbol: "I", label: "IRR", value: null },
    ],
    equations: [
      { id: "e1", target: "npv", expr: "NPV(r/100, cf)", latex: "@{npv}=NPV(@{r},@{cf})" },
      { id: "e2", target: "irr", expr: "IRR(cf)", latex: "@{irr}=IRR(@{cf})" },
    ],
  });
  assert.ok(parsed.ok);
  const c = compiled(parsed.model);
  const irr = evaluateModel(c, defaultInputs(c.model)).irr.display ?? 0;
  assert.ok(irr > 0.2 && irr < 0.3);
  const atIrr = evaluateModel(c, setInputValue(defaultInputs(c.model), "r", irr * 100));
  assert.equal(atIrr.npv.display, 0); // sisa ~1e-7 dari arus kas jutaan tampil sebagai 0
  assert.ok(Math.abs((evaluateModel(c, defaultInputs(c.model)).npv.display ?? 0) - 388771.26) < 0.01); // NPV sah tak disentuh
});

await test("kartu yang sama tidak digambar dua kali dalam satu teks (C12); token sebagian baru hanya memuat persamaan baru", async () => {
  const { transformCalcText } = await import("../src/lib/calc/tokens.ts");
  const fences = (text: string) => [...text.matchAll(/```calc-equation\n([^\n]*)\n```/g)].map((match) => match[1]);
  const twice = transformCalcText("Ringkas:\n\n[[calc:e1,e2]]\n\nRinci:\n\n[[calc:e1,e2]]\n\nSelesai.", "ready");
  assert.deepEqual(fences(twice), ["e1,e2"]);
  const partial = transformCalcText("[[calc:e1,e2]]\n\nlalu\n\n[[calc:e2,e3]]\n\ndan [[calc:e1]]", "ready");
  assert.deepEqual(fences(partial), ["e1,e2", "e3"]);
  assert.ok(!partial.includes("[[calc"));
  // kartu berbeda tetap semuanya tampil
  assert.deepEqual(fences(transformCalcText("[[calc:a]]\n\n[[calc:b]]", "ready")), ["a", "b"]);
});

await test("alias token nilai: id sinonim dipetakan ke variabel; alias tidak valid dibuang; salinan teks memakai nilai variabel", async () => {
  const { resolveValueId } = await import("../src/lib/calc/parse.ts");
  const { plainCalcText } = await import("../src/lib/calc/plain.ts");
  const base = {
    variables: [
      { id: "p", symbol: "P", label: "Pokok", value: 1000, unit: "Rp" },
      { id: "n", symbol: "n", label: "Periode", value: 5 },
      { id: "hasil", symbol: "F", label: "Hasil", value: null, unit: "Rp" },
    ],
    equations: [{ id: "e1", target: "hasil", expr: "p*n", latex: "@{hasil}=@{p}@{n}" }],
  };
  const parsed = validateCalcModel({ ...base, aliases: { pinjaman: "p", p: "n", hantu: "tidak_ada", "id salah": "p" } });
  assert.ok(parsed.ok);
  assert.deepEqual(parsed.ok && parsed.model.aliases, { pinjaman: "p" });
  assert.equal(resolveValueId(parsed.ok ? parsed.model : null, "pinjaman"), "p");
  assert.equal(resolveValueId(parsed.ok ? parsed.model : null, "lain"), "lain");
  assert.equal(validateCalcModel(base).ok && "aliases" in (validateCalcModel(base) as { model: object }).model, false);
  const text = "Pinjaman [[val:pinjaman|Rp 1.000]] total [[val:hasil|Rp 5.000]]\n\n```calc\n" + JSON.stringify({ ...base, aliases: { pinjaman: "p" } }) + "\n```";
  assert.equal(plainCalcText(text), "Pinjaman Rp 1.000 total Rp 5.000");
});
