import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { GLOBAL_SHORTCUTS, runAppCommand } from "@/lib/desktop-commands";

/** 14b.2e: satu registri shortcut; tabel §5 apple-design.md dan menu Electron harus sama dengannya. */
const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8");
const doc = read("../../../../docs/design/apple-design.md");
const menu = read("../../../desktop/src/app-menu.mjs");

const display = (combo: string) => combo.replace("mod+", "Ctrl+");

describe("shortcut registry", () => {
  it("every global shortcut appears in the apple-design.md table", () => {
    const table = doc.slice(doc.indexOf("## 5. Menu dan keyboard"), doc.indexOf("## 6."));
    for (const [combo] of GLOBAL_SHORTCUTS) {
      const shown = display(combo);
      const digit = /^mod\+[1-4]$/.test(combo);
      if (digit) expect(table, combo).toContain("`Ctrl+1` … `Ctrl+4`");
      else expect(table, combo).toContain(`\`${shown.toUpperCase().replace("CTRL+", "Ctrl+")}\``);
    }
  });

  it("menu accelerators match the registry for the commands the menu sends", () => {
    const registry = new Map(GLOBAL_SHORTCUTS.map(([combo, command]) => [command, combo]));
    for (const [, accelerator, command] of menu.matchAll(/accelerator: "CommandOrControl\+(.+?)"[^\n]*send\("([\w-]+)"\)/g).map((m) => [m[0], m[1], m[2]] as const)) {
      expect(registry.get(command as never), command).toBe(`mod+${accelerator!.replace("\\\\", "\\").toLowerCase()}`);
    }
  });

  it("search and sidebar cycling run their handlers", () => {
    const navigate = vi.fn();
    const toggle = vi.fn();
    const search = vi.fn();
    runAppCommand("search", navigate as never, toggle, search);
    runAppCommand("toggle-sidebar", navigate as never, toggle, search);
    expect([search.mock.calls.length, toggle.mock.calls.length, navigate.mock.calls.length]).toEqual([1, 1, 0]);
  });
});
