import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

/** Aturan desain di eslint.config.js (works-design.md §13 dan Lampiran A A10), diuji dengan ESLint sungguhan. */
const eslint = new ESLint({ cwd: fileURLToPath(new URL("..", import.meta.url)) });

async function severities(code: string, filePath: string): Promise<Record<string, number>> {
  const [result] = await eslint.lintText(code, { filePath });
  const out: Record<string, number> = {};
  for (const message of result!.messages) if (message.ruleId) out[message.ruleId] = Math.max(out[message.ruleId] ?? 0, message.severity);
  return out;
}

const COMPONENT = "src/components/example.tsx";

describe("class token rules", () => {
  it("raw palette colors are errors", async () => {
    const found = await severities('export const A = () => <p className="text-amber-700">x</p>;', COMPONENT);
    expect(found["works/class-tokens-error"]).toBe(2);
  });

  it("arbitrary text sizes are errors", async () => {
    const found = await severities('export const A = () => <p className="text-[13px]">x</p>;', COMPONENT);
    expect(found["works/class-tokens-error"]).toBe(2);
  });

  it("arbitrary em text sizes are errors (since 14b.6b)", async () => {
    const found = await severities('export const A = () => <code className="text-[0.8em]">x</code>;', COMPONENT);
    expect(found["works/class-tokens-error"]).toBe(2);
  });

  it("arbitrary radius is an error (since 14.2-f)", async () => {
    const found = await severities('export const A = () => <p className="rounded-[4px]">x</p>;', COMPONENT);
    expect(found["works/class-tokens-error"]).toBe(2);
    expect(found["works/class-tokens-warn"]).toBeUndefined();
  });

  it("transition-all is an error (since 14.5-e)", async () => {
    const found = await severities('export const A = () => <p className="transition-all">x</p>;', COMPONENT);
    expect(found["works/class-tokens-error"]).toBe(2);
    expect(found["works/class-tokens-warn"]).toBeUndefined();
  });

  it("raw hex colors and arbitrary shadows are errors outside registered files (since 14b.6d)", async () => {
    const hex = await severities('export const A = () => <p style={{ color: "#facc15" }}>x</p>;', COMPONENT);
    expect(hex["works/class-tokens-error"]).toBe(2);
    const shadow = await severities('export const A = () => <p className="shadow-[0_1px_2px_black]">x</p>;', COMPONENT);
    expect(shadow["works/class-tokens-error"]).toBe(2);
    const registered = await severities('export const A = () => <p style={{ color: "#facc15" }}>x</p>;', "src/components/file-type-icon.tsx");
    expect(registered["works/class-tokens-error"]).toBeUndefined();
  });

  it("size-3 and size-3.5 icons are errors (since 14b.6f)", async () => {
    for (const cls of ["size-3", "size-3.5", "mt-1 size-3 shrink-0"]) {
      const found = await severities(`export const A = () => <p className="${cls}">x</p>;`, COMPONENT);
      expect(found["works/class-tokens-error"], cls).toBe(2);
    }
    const ok = await severities('export const A = () => <p className="icon-sm size-30 size-4">x</p>;', COMPONENT);
    expect(ok["works/class-tokens-error"]).toBeUndefined();
  });

  it("token classes are accepted", async () => {
    const found = await severities('export const A = () => <p className="rounded-md text-callout text-warning">x</p>;', COMPONENT);
    expect(found["works/class-tokens-error"]).toBeUndefined();
    expect(found["works/class-tokens-warn"]).toBeUndefined();
  });
});

describe("raw <button> rule", () => {
  const code = 'export const A = () => <button type="button">x</button>;';

  it("is an error outside components/ui (since 14b.6e)", async () => {
    expect((await severities(code, COMPONENT))["no-restricted-syntax"]).toBe(2);
    expect((await severities(code, "src/routes/page.tsx"))["no-restricted-syntax"]).toBe(2);
  });

  it("is allowed inside components/ui and in the shared button wrappers", async () => {
    expect((await severities(code, "src/components/ui/segmented.tsx"))["no-restricted-syntax"]).toBeUndefined();
    expect((await severities(code, "src/components/icon-button.tsx"))["no-restricted-syntax"]).toBeUndefined();
    expect((await severities(code, "src/components/toolbar-button.tsx"))["no-restricted-syntax"]).toBeUndefined();
  });

  it("is allowed in tests", async () => {
    expect((await severities(code, "src/components/example.test.tsx"))["no-restricted-syntax"]).toBeUndefined();
  });
});

describe("other control rules (since 14b.6e)", () => {
  it("raw <select> is an error, but not inside components/ui", async () => {
    const code = "export const A = () => <select><option>x</option></select>;";
    expect((await severities(code, COMPONENT))["no-restricted-syntax"]).toBe(2);
    expect((await severities(code, "src/components/ui/unstyled.tsx"))["no-restricted-syntax"]).toBeUndefined();
  });

  it("window.prompt, alert and confirm are errors", async () => {
    for (const call of ["window.prompt('x')", "window.alert('x')", "window.confirm('x')", "confirm('x')"]) {
      const found = await severities(`export const run = () => ${call};`, COMPONENT);
      expect(found["no-restricted-properties"] ?? found["no-restricted-globals"], call).toBe(2);
    }
  });

  it("exhaustive-deps is an error", async () => {
    const code = 'import { useEffect } from "react"; export function A({ n }: { n: number }) { useEffect(() => { console.log(n); }, []); return null; }';
    expect((await severities(code, COMPONENT))["react-hooks/exhaustive-deps"]).toBe(2);
  });
});

describe("i18n layer is gone (14b.18 / L8.8)", () => {
  it("importing lib/i18n or calling useI18n is an error (mutation check)", async () => {
    const mutated = 'import { useI18n } from "@/lib/i18n";\nexport const A = () => { const { t } = useI18n(); return <p>{t("x")}</p>; };';
    const found = await severities(mutated, COMPONENT);
    expect(found["works/no-i18n-layer"]).toBe(2);
    for (const source of ["./i18n", "../lib/i18n", "@/lib/i18n"]) {
      const f = await severities(`import { translate } from "${source}";\nexport const x = translate("a");`, "src/lib/example.ts");
      expect(f["works/no-i18n-layer"], source).toBe(2);
    }
  });

  it("plain English text and unrelated imports are fine", async () => {
    const found = await severities('import { cn } from "@/lib/utils";\nexport const A = () => <p className={cn("x")}>Close</p>;', COMPONENT);
    expect(found["works/no-i18n-layer"]).toBeUndefined();
  });
});
