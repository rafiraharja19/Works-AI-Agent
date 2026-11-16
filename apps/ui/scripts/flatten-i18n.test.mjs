// Uji fixture codemod flatten-i18n: tiap kasus rencana-14b-18 §3, plus kasus yang harus dibiarkan.
import { describe, expect, it } from "vitest";
import { flattenSource } from "./flatten-i18n.mjs";

const dict = new Map(
  Object.entries({
    "a.title": "Archived conversations",
    "a.quote": "Don't delete",
    "a.amp": "Tom & Jerry",
    "a.ver": "Version {n}/{total}",
    "a.missing": "Hello {name} and {other}",
    "a.back": "Back",
    "a.next": "Next",
    "a.tick": "It costs `5` ${x} \ done",
    "a.plain": "No params here {n}",
  }),
);
const run = (src, file = "x.tsx") => flattenSource(src, file, dict);
const head = 'import { useI18n } from "@/lib/i18n";\n';

describe("flatten-i18n", () => {
  it("kunci literal sebagai anak JSX menjadi teks JSX", () => {
    const r = run(`${head}export function A() {\n  const { t } = useI18n();\n  return <h1>{t("a.title")}</h1>;\n}\n`);
    expect(r.output).toBe(`export function A() {\n  return <h1>Archived conversations</h1>;\n}\n`);
    expect(r.replaced).toBe(1);
  });

  it("teks dengan apostrof atau & di anak JSX menjadi {\"…\"}", () => {
    const r = run(`${head}function A() {\n  const { t } = useI18n();\n  return <p>{t("a.quote")}{t("a.amp")}</p>;\n}\n`);
    expect(r.output).toContain('<p>{"Don\'t delete"}{"Tom & Jerry"}</p>');
  });

  it("atribut JSX: teks aman menjadi atribut string, selain itu {\"…\"}", () => {
    const r = run(`${head}function A() {\n  const { t } = useI18n();\n  return <b aria-label={t("a.back")} title={t("a.quote")} />;\n}\n`);
    expect(r.output).toContain('aria-label="Back" title={"Don\'t delete"}');
  });

  it("kunci dengan parameter menjadi template literal; bentuk {n: x} dan shorthand", () => {
    const r = run(`${head}function A({ i, count }: P) {\n  const { t } = useI18n();\n  const s = t("a.ver", { n: i + 1, total: count });\n  return s;\n}\n`);
    expect(r.output).toContain("const s = `Version ${i + 1}/${count}`;");
    const r2 = run(`${head}function A({ n, total }: P) {\n  const { t } = useI18n();\n  return <i>{t("a.ver", { n, total })}</i>;\n}\n`);
    expect(r2.output).toContain("<i>{`Version ${n}/${total}`}</i>");
  });

  it("placeholder tanpa pasangan tetap {nama}; parameter sederhana yang tak terpakai dibuang", () => {
    const r = run(`${head}function A({ who, z }: P) {\n  const { t } = useI18n();\n  return t("a.missing", { name: who, z });\n}\n`);
    expect(r.output).toContain("return `Hello ${who} and {other}`;");
  });

  it("teks tanpa parameter tetap memuat {n} apa adanya", () => {
    const r = run(`${head}function A() {\n  const { t } = useI18n();\n  return t("a.plain");\n}\n`);
    expect(r.output).toContain('return "No params here {n}";');
  });

  it("karakter khusus template di-escape: hasil dievaluasi sama dengan interpolate", () => {
    const r = run(`${head}function A({ x }: P) {\n  const { t } = useI18n();\n  return t("a.tick", { x });\n}\n`);
    const body = r.output.split("return ")[1].split(";\n")[0];
    // kamus: "It costs `5` ${x} \ done"; {x} di dalam ${x} tetap placeholder, jadi "$" + nilai
    expect(new Function("x", `return ${body};`)("V")).toBe("It costs `5` $V \ done");
  });

  it("ternary berkunci literal; diberi kurung di dalam operasi biner", () => {
    const r = run(`${head}function A({ ok }: P) {\n  const { t } = useI18n();\n  const a = t(ok ? "a.back" : "a.next");\n  const b = t(ok ? "a.back" : "a.next") + "!";\n  return <i title={t(ok ? "a.back" : "a.next")}>{t(ok ? "a.back" : "a.next")}</i>;\n}\n`);
    expect(r.output).toContain('const a = ok ? "Back" : "Next";');
    expect(r.output).toContain('const b = (ok ? "Back" : "Next") + "!";');
    expect(r.output).toContain('<i title={ok ? "Back" : "Next"}>{ok ? "Back" : "Next"}</i>');
  });

  it("t dibuang dari array dependensi; hook dan impor dibuang", () => {
    const r = run(`import { useCallback } from "react";\n${head}function A() {\n  const { t } = useI18n();\n  const f = useCallback(() => t("a.back"), [t]);\n  const g = useCallback(() => t("a.back"), [x, t]);\n  return f;\n}\n`);
    expect(r.output).toContain('useCallback(() => "Back", [])');
    expect(r.output).toContain('useCallback(() => "Back", [x])');
    expect(r.output).not.toContain("useI18n");
  });

  it("lang tetap ada; hanya t dibuang dari destrukturisasi; impor tetap", () => {
    const r = run(`${head}function A() {\n  const { lang, t } = useI18n();\n  return <b>{t("a.back")}{lang}</b>;\n}\n`);
    expect(r.output).toContain("const { lang } = useI18n();");
    expect(r.output).toContain("<b>Back{lang}</b>");
    expect(r.output).toContain('import { useI18n } from "@/lib/i18n";');
  });

  it("impor lain dari lib/i18n tetap bila useI18n dibuang", () => {
    const r = run(`import { useI18n, type TranslationKey } from "@/lib/i18n";\nfunction A() {\n  const { t } = useI18n();\n  return t("a.back");\n}\nconst K: TranslationKey = "a.back";\n`);
    expect(r.output).toContain('import { type TranslationKey } from "@/lib/i18n";');
  });

  it("panggilan non-literal dan t sebagai nilai dibiarkan (hook tetap), literal lain tetap diganti", () => {
    const src = `${head}function A({ k, v }: P) {\n  const { t } = useI18n();\n  const a = t(k);\n  const b = t("a.back");\n  return helper(t, v) + a + b;\n}\n`;
    const r = run(src);
    expect(r.output).toContain("const { t } = useI18n();");
    expect(r.output).toContain('const b = "Back";');
    expect(r.output).toContain("const a = t(k);");
    expect(r.skipped.length).toBeGreaterThan(0);
  });

  it("kunci tak dikenal dibiarkan dan dilaporkan", () => {
    const r = run(`${head}function A() {\n  const { t } = useI18n();\n  return t("tidak.ada");\n}\n`);
    expect(r.output).toContain('t("tidak.ada")');
    expect(r.skipped[0].reason).toMatch(/tak ada di kamus/);
  });

  it("panggilan bersarang di parameter diganti pada putaran berikutnya", () => {
    const r = run(`${head}function A() {\n  const { t } = useI18n();\n  return t("a.ver", { n: t("a.back"), total: 2 });\n}\n`);
    expect(r.output).toContain("return `Version ${\"Back\"}/${2}`;");
  });

  it("dua komponen dalam satu berkas dipangkas sendiri-sendiri", () => {
    const r = run(`${head}function A() {\n  const { t } = useI18n();\n  return <i>{t("a.back")}</i>;\n}\nfunction B({ k }: P) {\n  const { t } = useI18n();\n  return <i>{t(k)}</i>;\n}\n`);
    expect(r.output).toContain("<i>Back</i>");
    expect(r.output).toContain("const { t } = useI18n();");
    expect(r.output.match(/useI18n\(\)/g)).toHaveLength(1);
  });

  it("berkas tanpa hook tidak berubah", () => {
    const src = "export const x = 1;\n";
    expect(run(src).output).toBe(src);
  });
});

describe("flatten-i18n --globals", () => {
  it("meratakan panggilan penerjemah global tanpa hook, termasuk ternary", () => {
    const r = flattenSource('import { translate } from "@/lib/i18n";\nconst a = translate("a.back");\nconst b = fail(ok ? "a.next" : "a.back");\nfunction fail(k) { return foundation(ok ? "a.next" : "a.back"); }\n', "x.ts", dict, ["translate", "foundation"]);
    expect(r.output).toContain('const a = "Back";');
    expect(r.output).not.toContain("foundation(");
    expect(r.output).toContain('return ok ? "Next" : "Back";');
  });
});
