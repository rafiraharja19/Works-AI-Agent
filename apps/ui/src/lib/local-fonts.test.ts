// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { filterMonospaceFamilies, isMonospace, loadMonospaceFonts, resetLocalFontsCache } from "@/lib/local-fonts";

const measure = (font: string, text: string) => (/"Fixed/.test(font) ? text.length * 8 : text === "iiii" ? 20 : 40);

describe("local-fonts", () => {
  it("isMonospace membandingkan lebar iiii dan WWWW", () => {
    expect(isMonospace("Fixed A", measure)).toBe(true);
    expect(isMonospace("Arial", measure)).toBe(false);
  });
  it("isMonospace membuang font simbol tanpa glyph huruf (lebar mengikuti fallback)", () => {
    const iconFont = (font: string, text: string) => (font.endsWith("monospace") ? text.length * 8 : text.length * 10);
    expect(isMonospace("Icons", iconFont)).toBe(false);
  });
  it("filterMonospaceFamilies: unik, terurut, hanya nama lolos CODE_FONT_PATTERN", () => {
    expect(filterMonospaceFamilies(["Fixed B", "Fixed A", "Fixed B", "Arial", "Fixed.X", ""], measure)).toEqual(["Fixed A", "Fixed B"]);
  });
  it("loadMonospaceFonts: tanpa API atau ditolak -> daftar kosong", async () => {
    resetLocalFontsCache();
    expect(await loadMonospaceFonts()).toEqual([]);
    (window as unknown as { queryLocalFonts: () => Promise<never> }).queryLocalFonts = () => Promise.reject(new Error("denied"));
    HTMLCanvasElement.prototype.getContext = (() => ({ measureText: () => ({ width: 1 }) })) as never;
    resetLocalFontsCache();
    expect(await loadMonospaceFonts()).toEqual([]);
    (window as unknown as { queryLocalFonts: () => Promise<{ family: string }[]> }).queryLocalFonts = async () => [{ family: "X" }];
    HTMLCanvasElement.prototype.getContext = (() => ({ measureText: (t: string) => ({ width: t.length * 8 }) })) as never;
    expect(await loadMonospaceFonts()).toEqual(["X"]); // kegagalan tidak di-cache
    delete (window as unknown as { queryLocalFonts?: unknown }).queryLocalFonts;
  });
});
