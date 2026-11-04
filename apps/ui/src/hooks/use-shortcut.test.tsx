// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatShortcut, listShortcuts, matches, useShortcut } from "@/hooks/use-shortcut";

afterEach(cleanup);

function Probe({ combo, onRun, ...options }: { combo: string; onRun: () => void; scope?: "global" | "page"; priority?: number; allowInInput?: boolean; description?: string; enabled?: boolean }) {
  useShortcut(combo, onRun, options);
  return <input aria-label="field" />;
}

const press = (init: KeyboardEventInit, target: Element | Window = window) => fireEvent.keyDown(target, init);

describe("formatShortcut", () => {
  it("writes Ctrl+Shift+N on Windows and symbols on Mac", () => {
    expect(formatShortcut("mod+shift+n", false)).toBe("Ctrl+Shift+N");
    expect(formatShortcut("mod+k", false)).toBe("Ctrl+K");
    expect(formatShortcut("mod+,", false)).toBe("Ctrl+,");
    expect(formatShortcut("escape", false)).toBe("Esc");
    expect(formatShortcut("mod+shift+n", true)).toBe("⇧⌘N");
  });

  it("never prints the raw Mod+ prefix", () => {
    expect(formatShortcut("mod+k", false)).not.toMatch(/Mod\+/);
    expect(readFileSync("src/lib/i18n.tsx", "utf8")).not.toMatch(/Mod\+/);
  });
});

describe("matches", () => {
  it("requires exactly the modifiers in the combo", () => {
    const event = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);
    expect(matches(event({ key: "n", ctrlKey: true }), "mod+n", false)).toBe(true);
    expect(matches(event({ key: "n", ctrlKey: true, shiftKey: true }), "mod+n", false)).toBe(false);
    expect(matches(event({ key: "n", metaKey: true }), "mod+n", false)).toBe(false);
    expect(matches(event({ key: "n", metaKey: true }), "mod+n", true)).toBe(true);
    expect(matches(event({ key: "\\", ctrlKey: true }), "mod+\\", false)).toBe(true);
  });
});

describe("shortcut registry", () => {
  it("runs a registered shortcut and removes it on unmount", () => {
    const run = vi.fn();
    const view = render(<Probe combo="mod+n" onRun={run} description="New chat" />);
    press({ key: "n", ctrlKey: true });
    expect(run).toHaveBeenCalledTimes(1);
    expect(listShortcuts().map((item) => item.combo)).toContain("mod+n");
    view.unmount();
    press({ key: "n", ctrlKey: true });
    expect(run).toHaveBeenCalledTimes(1);
    expect(listShortcuts()).toHaveLength(0);
  });

  it("page scope beats global scope for the same keys, and the global one resumes afterwards", () => {
    const global = vi.fn();
    const page = vi.fn();
    render(<Probe combo="mod+n" onRun={global} scope="global" />);
    const pageView = render(<Probe combo="mod+n" onRun={page} scope="page" />);
    press({ key: "n", ctrlKey: true });
    expect([global.mock.calls.length, page.mock.calls.length]).toEqual([0, 1]);
    pageView.unmount();
    press({ key: "n", ctrlKey: true });
    expect([global.mock.calls.length, page.mock.calls.length]).toEqual([1, 1]);
  });

  it("higher priority wins within the same scope", () => {
    const low = vi.fn();
    const high = vi.fn();
    render(<Probe combo="mod+k" onRun={high} priority={5} />);
    render(<Probe combo="mod+k" onRun={low} priority={1} />);
    press({ key: "k", ctrlKey: true });
    expect([high.mock.calls.length, low.mock.calls.length]).toEqual([1, 0]);
  });

  it("ignores text inputs unless allowInInput is set; disabled entries never fire", () => {
    const blocked = vi.fn();
    const allowed = vi.fn();
    const disabled = vi.fn();
    const view = render(
      <>
        <Probe combo="mod+k" onRun={blocked} />
        <Probe combo="mod+n" onRun={allowed} allowInInput />
        <Probe combo="mod+m" onRun={disabled} enabled={false} allowInInput />
      </>,
    );
    const field = view.getAllByLabelText("field")[0]!;
    press({ key: "k", ctrlKey: true }, field);
    press({ key: "n", ctrlKey: true }, field);
    press({ key: "m", ctrlKey: true }, field);
    expect([blocked.mock.calls.length, allowed.mock.calls.length, disabled.mock.calls.length]).toEqual([0, 1, 0]);
  });
});

describe("Esc yang sudah dipakai lapisan overlay (14b.17d)", () => {
  it("tidak menjalankan shortcut Esc bila keydown sudah dibatalkan (popover Select menutup dirinya saja)", () => {
    const stop = vi.fn();
    render(<Probe combo="escape" onRun={stop} />);
    const consumed = new KeyboardEvent("keydown", { key: "Escape", cancelable: true, bubbles: true });
    consumed.preventDefault();
    window.dispatchEvent(consumed);
    expect(stop).not.toHaveBeenCalled();
    press({ key: "Escape" });
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
