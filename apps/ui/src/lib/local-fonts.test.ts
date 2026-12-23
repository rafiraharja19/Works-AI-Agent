// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { BUNDLED_FONTS, filterMonospaceFamilies, getBundledFonts, isMonospace, loadMonospaceFonts, loadSystemFonts, normalizeFontList, resetLocalFontsCache } from "@/lib/local-fonts";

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
  it("normalizeFontList dan getBundledFonts membaca konfigurasi font bundel yang bisa diperluas", () => {
    expect(normalizeFontList(["Segoe UI", "arial", "Arial", "bad;font", ""])).toEqual(["arial", "Segoe UI"]);
    expect(getBundledFonts("ui").map((f) => f.family)).toEqual(expect.arrayContaining(["Inter Variable", "Geist", "Source Serif 4"]));
    expect(getBundledFonts("code").map((f) => f.family)).toEqual(expect.arrayContaining(["JetBrains Mono", "Geist Mono", "Fira Code"]));
    const extended = [...BUNDLED_FONTS, { family: "Custom Bundled", label: "Custom Bundled", kind: "ui" as const, alwaysAvailable: true }];
    expect(getBundledFonts("ui", extended).map((f) => f.family)).toContain("Custom Bundled");
  });
  it("loadSystemFonts memakai IPC Electron bila tersedia dan jatuh kembali aman saat gagal", async () => {
    resetLocalFontsCache();
    window.works = {
      desktop: {
        listSystemFonts: async () => ["Segoe UI", "Consolas", "bad;css"],
      } as never,
    };
    expect(await loadSystemFonts()).toEqual(["Consolas", "Segoe UI"]);

    // Kegagalan IPC tidak di-cache dan mengembalikan []
    resetLocalFontsCache();
    window.works = {
      desktop: {
        listSystemFonts: async () => {
          throw new Error("ipc failed");
        },
      } as never,
    };
    expect(await loadSystemFonts()).toEqual([]);
    delete window.works;
  });
  it("loadMonospaceFonts: tanpa API atau ditolak -> daftar kosong", async () => {
    resetLocalFontsCache();
    delete window.works;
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
