import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

// Fase 30.3 revisi: di dark, tombol Allow/Always allow/Deny dan Cancel memakai latar token kartu/panel (border tetap).
describe("dark button surface", () => {
  it("option rows use dark:bg-card like the card", () => {
    const source = read("./question-card.tsx");
    expect(source.match(/border-border bg-background hover:border-border-strong hover:bg-surface dark:bg-card dark:hover:bg-surface-2/g)?.length).toBe(2);
  });
  it("rule panel Cancel uses dark:bg-surface like the panel", () => {
    expect(read("./rule-panel.tsx")).toContain('className="dark:bg-surface dark:hover:bg-surface-2"');
  });
});
