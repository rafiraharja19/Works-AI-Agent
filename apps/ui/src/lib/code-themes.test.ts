import { describe, expect, it } from "vitest";
import { contrast, parseHex } from "./code-color";
import { CODE_THEMES, DEFAULT_CODE_THEME, MIN_MUTED_CONTRAST, MIN_TEXT_CONTRAST, loadCodeTheme, resolveCodeThemeMeta } from "./code-themes";

const rgb = (hex: string) => parseHex(hex)!;

describe("code themes", () => {
  it("has 30 themes (11 light, 19 dark), unique ids, no pierre", () => {
    expect(CODE_THEMES).toHaveLength(30);
    expect(new Set(CODE_THEMES.map((t) => t.id)).size).toBe(30);
    expect(CODE_THEMES.filter((t) => t.mode === "light")).toHaveLength(11);
    expect(CODE_THEMES.some((t) => t.id.startsWith("pierre"))).toBe(false);
  });

  it("unknown or wrong-mode id falls back to the default of that mode", () => {
    expect(resolveCodeThemeMeta("nope", "light").id).toBe(DEFAULT_CODE_THEME.light);
    expect(resolveCodeThemeMeta(undefined, "dark").id).toBe(DEFAULT_CODE_THEME.dark);
    expect(resolveCodeThemeMeta("github-dark", "light").id).toBe(DEFAULT_CODE_THEME.light);
    expect(resolveCodeThemeMeta("nord", "dark").id).toBe("nord");
  });

  it.each(CODE_THEMES.map((t) => [t.id, t.mode] as const))("%s: complete and passes contrast", async (id, mode) => {
    const t = await loadCodeTheme(id, mode);
    for (const key of ["bg", "fg", "gutterFg", "lineHighlightBg", "selectionBg", "diffAddBg", "diffRemoveBg", "searchMatchBg"] as const) {
      expect(t[key], key).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(t.registration.name).toBe(id);
    expect(contrast(rgb(t.fg), rgb(t.bg))).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect(contrast(rgb(t.gutterFg), rgb(t.bg))).toBeGreaterThanOrEqual(MIN_MUTED_CONTRAST);
    expect(contrast(rgb(t.tokens.comment), rgb(t.bg))).toBeGreaterThanOrEqual(MIN_MUTED_CONTRAST);
    const comments = (t.registration.tokenColors as { scope?: string | string[]; settings?: { foreground?: string } }[]).filter((r) =>
      [r.scope ?? []].flat().some((s) => s.startsWith("comment")),
    );
    for (const r of comments) if (r.settings?.foreground) expect(contrast(rgb(r.settings.foreground), rgb(t.bg))).toBeGreaterThanOrEqual(MIN_MUTED_CONTRAST);
  });

  it("loadCodeTheme with unknown id returns the default theme", async () => {
    expect((await loadCodeTheme("zzz", "dark")).id).toBe("claude-dark");
  });
});
