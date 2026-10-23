// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { describe, expect, it } from "vitest";

const read = (name: string) => readFileSync(new NodeURL(`./${name}`, import.meta.url), "utf8");

/** 14.2-d: tombol di tiga berkas ini memakai komponen bersama, bukan <button> dengan kelas sendiri. */
describe("no raw <button> in the migrated files", () => {
  for (const file of ["chat-artifact-diagram.tsx", "chat-ask-user-question.tsx", "chat-archive-dialog.tsx"]) {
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
    for (const file of ["chat-artifact-diagram.tsx", "chat-ask-user-question.tsx", "chat-archive-dialog.tsx"]) {
      expect(read(file), file).not.toMatch(/btn-primary|btn-secondary/);
    }
  });
});
