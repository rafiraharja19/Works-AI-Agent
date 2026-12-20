import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = (path: string) => resolve(__dirname, "..", path);
const read = (path: string) => readFileSync(src(path), "utf8");

/** N14b-43 dan N14b-47/55 (R6): satu token lebar, satu composer. */
describe("gerbang lebar kolom chat (R6)", () => {
  const files = [
    "components/chat-pane-content.tsx",
    "components/chat-dock.tsx",
    "components/chat-goal-bar.tsx",
    "components/chat-todo-progress.tsx",
    "components/chat-notice.tsx",
    "components/dock-hint.tsx",
    "components/chat-composer.tsx",
    "components/side-chat-content.tsx",
  ];

  it("tanpa max-w-3xl dan max-w-[768px] di berkas chat", () => {
    for (const file of files) {
      const text = read(file);
      expect(text, file).not.toMatch(/max-w-3xl|max-w-\[768px\]/);
    }
  });

  it("kolom pesan, dock, goal bar, todo bar, dan composer memakai --chat-column-width", () => {
    for (const file of files.filter((f) => !f.includes("side-chat")))
      expect(read(file), file).toContain("--chat-column-width");
    expect(read("styles.css")).toMatch(/--chat-column-width:\s*48rem/);
    expect(read("styles.css")).toMatch(/--chat-content-width:[^;]*var\(--chat-column-width\)/);
  });

  it("SideComposer dihapus dan bubble side chat 85% dengan teks text-callout (mockup .sum 13px)", () => {
    expect(existsSync(src("components/chat-side-composer.tsx"))).toBe(false);
    const side = read("components/side-chat-content.tsx");
    expect(side).not.toContain("SideComposer");
    expect(side).toContain('variant="side"');
    expect(side).toContain("max-w-[85%]");
    expect(side).not.toContain("max-w-[88%]");
    const bubble = side.match(/max-w-\[85%\][^"]*/)?.[0] ?? "";
    expect(bubble).toContain("text-callout");
  });
});
