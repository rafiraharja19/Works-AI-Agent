import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import appCommands from "../../../desktop/src/app-commands.json";
import { GLOBAL_SHORTCUTS, runAppCommand } from "@/lib/desktop-commands";

/** 14b.2e: satu registri shortcut; tabel Lampiran A A5 works-design.md dan menu Electron harus sama dengannya. */
const read = (relative: string) => readFileSync(new URL(relative, import.meta.url), "utf8");
const doc = read("../../../../docs/design/works-design.md");

const display = (combo: string) => combo.replace("mod+", "Ctrl+");

describe("shortcut registry", () => {
  it("every global shortcut appears in the works-design.md table", () => {
    const start = doc.indexOf("### A5. Menu dan keyboard");
    const end = doc.indexOf("### A6.", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const table = doc.slice(start, end);
    for (const [combo] of GLOBAL_SHORTCUTS) {
      const shown = display(combo);
      const digit = /^mod\+[1-4]$/.test(combo);
      if (digit) expect(table, combo).toContain("`Ctrl+1` … `Ctrl+4`");
      else expect(table, combo).toContain(`\`${shown.toUpperCase().replace("CTRL+", "Ctrl+")}\``);
    }
  });

  it("every menu-flagged registry command appears in the Electron menu with the same accelerator", async () => {
    // @ts-expect-error berkas .mjs desktop tanpa deklarasi tipe
    const { appMenuTemplate, toAccelerator } = await import("../../../desktop/src/app-menu.mjs");
    const items = (appMenuTemplate({ isPackaged: true, send: () => undefined }) as Array<{ submenu: Array<{ label?: string; accelerator?: string }> }>).flatMap((m) => m.submenu);
    for (const [combo, command] of GLOBAL_SHORTCUTS) {
      const entry = appCommands.find((item) => item.command === command)!;
      if (!entry.menu) continue;
      const item = items.find((candidate) => candidate.label === entry.label);
      expect(item, command).toBeDefined();
      expect(item!.accelerator, command).toBe(toAccelerator(combo));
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

  it("Ctrl+3 goes to Memory", () => {
    const navigate = vi.fn();
    const [, command] = GLOBAL_SHORTCUTS.find(([combo]) => combo === "mod+3")!;
    expect(appCommands.find((item) => item.command === command)?.label).toBe("Go to Memory");
    runAppCommand(command, navigate as never, vi.fn());
    expect(navigate).toHaveBeenCalledWith({ to: "/memory" });
  });

  it("Go to Tasks opens the single Tasks page without an old tab address", () => {
    const navigate = vi.fn();
    runAppCommand("go-tasks", navigate as never, vi.fn());
    expect(navigate).toHaveBeenCalledWith({ to: "/tasks" });
  });

  it("UI-handled menu commands are menu-only and dispatch the app-command event", async () => {
    expect(GLOBAL_SHORTCUTS.map(([, command]) => command)).not.toContain("shortcuts");
    expect(GLOBAL_SHORTCUTS.map(([, command]) => command)).not.toContain("side-chat");
    // @ts-expect-error berkas .mjs desktop tanpa deklarasi tipe
    const { appMenuTemplate } = await import("../../../desktop/src/app-menu.mjs");
    const menu = appMenuTemplate({ isPackaged: true, send: () => undefined, onAbout: () => undefined, onCheckUpdates: () => undefined }) as Array<{ label: string; submenu: Array<{ label?: string; type?: string; accelerator?: string }> }>;
    const help = menu.find((m) => m.label === "Help")!.submenu;
    expect(help.map((i) => i.label ?? i.type)).toEqual(["Keyboard Shortcuts", "separator", "About Works", "Check for Updates…"]);
    expect(help[0].accelerator).toBe("CommandOrControl+/");
    expect(menu.find((m) => m.label === "View")!.submenu.find((i) => i.label === "Side Chat")?.accelerator).toBe("CommandOrControl+;");
    vi.stubGlobal("window", new EventTarget());
    const seen: string[] = [];
    const listen = (event: Event) => seen.push((event as CustomEvent<string>).detail);
    window.addEventListener("works:app-command", listen);
    runAppCommand("shortcuts", vi.fn() as never, vi.fn());
    runAppCommand("side-chat", vi.fn() as never, vi.fn());
    window.removeEventListener("works:app-command", listen);
    vi.unstubAllGlobals();
    expect(seen).toEqual(["shortcuts", "side-chat"]);
  });
});
