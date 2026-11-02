import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

/** Aturan desain di eslint.config.js (apple-design.md §10), diuji dengan ESLint sungguhan. */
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

  it("token classes are accepted", async () => {
    const found = await severities('export const A = () => <p className="rounded-md text-callout text-warning">x</p>;', COMPONENT);
    expect(found["works/class-tokens-error"]).toBeUndefined();
    expect(found["works/class-tokens-warn"]).toBeUndefined();
  });
});

describe("raw <button> rule", () => {
  const code = 'export const A = () => <button type="button">x</button>;';

  it("warns outside components/ui", async () => {
    expect((await severities(code, COMPONENT))["no-restricted-syntax"]).toBe(1);
    expect((await severities(code, "src/routes/page.tsx"))["no-restricted-syntax"]).toBe(1);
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
