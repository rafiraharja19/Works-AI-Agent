// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(new NodeURL(`./${name}`, import.meta.url), "utf8");

/** 14.2-d: tombol di tiga berkas ini memakai komponen bersama, bukan <button> dengan kelas sendiri. */
describe("no raw <button> in the migrated files", () => {
  for (const file of ["chat-artifact-diagram.tsx", "question-card/question-card.tsx", "chat-archive-dialog.tsx"]) {
    it(`${file} uses the shared button components`, () => {
      const source = read(file);
      expect(source).not.toMatch(/<button\b/);
      expect(source).toMatch(/components\/(ui\/button|icon-button)"/);
    });
  }

  it("the private icon button class and the archive 'control' class are gone", () => {
    expect(read("chat-artifact-diagram.tsx")).not.toContain("const iconBtn");
    expect(read("chat-archive-dialog.tsx")).not.toContain("const control");
  });

  it("legacy button CSS classes are not used in the migrated files", () => {
    for (const file of ["chat-artifact-diagram.tsx", "question-card/question-card.tsx", "chat-archive-dialog.tsx"]) {
      expect(read(file), file).not.toMatch(/btn-primary|btn-secondary/);
    }
  });
});

/** 14b.6e: <button> dan <select> mentah hanya ada di components/ui dan pembungkus tombol; sisanya lewat Button/IconButton/UnstyledButton/Select. */
describe("no raw controls outside the wrappers (14b.6e)", () => {
  const files = Object.entries(
    import.meta.glob(["../**/*.tsx", "!../**/*.test.tsx", "!../components/ui/**", "!../components/icon-button.tsx", "!../components/toolbar-button.tsx", "!../lib/confirm.tsx"], { query: "?raw", import: "default", eager: true }) as Record<string, string>,
  );

  it("scans the whole tree", () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it("has no <button> or <select> tags", () => {
    const found = files.filter(([, text]) => /<(button|select)[\s>]/.test(text)).map(([file]) => file);
    expect(found).toEqual([]);
  });

  it("has no NativeSelect (removed in 14b.17g)", () => {
    const found = files.filter(([, text]) => /<NativeSelect[\s/>]/.test(text)).map(([file]) => file);
    expect(found).toEqual([]);
  });

  it("has no native checkbox, datetime-local, time, or file inputs (14b.17g): use Checkbox/Switch, DateTimeField, FilePickButton from components/ui", () => {
    const found = files.filter(([, text]) => /type=\{?\s*["'](checkbox|datetime-local|time|file)["']/.test(text)).map(([file]) => file);
    expect(found).toEqual([]);
  });

  it("the legacy .btn-primary and .btn-secondary classes are gone", () => {
    const used = files.filter(([, text]) => /btn-primary|btn-secondary/.test(text)).map(([file]) => file);
    expect(used).toEqual([]);
  });
});
