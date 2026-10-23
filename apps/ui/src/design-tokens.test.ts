import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Menjaga token desain di styles.css (docs/design/apple-design.md §2): setiap token ada di light dan dark,
 * dan pasangan teks/latar utama lolos kontras WCAG 4.5:1 (dihitung, bukan ditebak).
 */
const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function block(selector: RegExp): Record<string, string> {
  const match = css.match(selector);
  if (!match) throw new Error(`blok CSS tidak ditemukan: ${selector}`);
  const vars: Record<string, string> = {};
  for (const [, name, value] of match[1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[name!] = value!.trim();
  return vars;
}

const dark = block(/:root,\s*:root\[data-theme="dark"\]\s*\{([^}]*)\}/);
const light = block(/:root\[data-theme="light"\]\s*\{([^}]*)\}/);

type Rgba = [number, number, number, number];

function parseColor(raw: string): Rgba {
  const value = raw.trim().toLowerCase();
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const h = hex[1]!.length === 3 ? hex[1]!.split("").map((c) => c + c).join("") : hex[1]!;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
  }
  const fn = value.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
  if (fn) return [Number(fn[1]), Number(fn[2]), Number(fn[3]), fn[4] === undefined ? 1 : Number(fn[4])];
  throw new Error(`warna tidak dikenali: ${raw}`);
}

function over([r, g, b, a]: Rgba, [br, bg, bb]: Rgba): Rgba {
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a), 1];
}

function luminance([r, g, b]: Rgba): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(vars: Record<string, string>, fg: string, bg: string): number {
  const background = parseColor(vars[bg]!);
  const foreground = over(parseColor(vars[fg]!), background);
  const [hi, lo] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (hi! + 0.05) / (lo! + 0.05);
}

const REQUIRED = [
  "--bg", "--bg-elev", "--bg-elev-2", "--card", "--fg", "--muted", "--tertiary", "--border", "--border-strong", "--border-emphasis",
  "--accent", "--accent-link", "--accent-foreground", "--primary", "--primary-foreground",
  "--destructive", "--destructive-foreground", "--destructive-text",
  "--status-success", "--status-success-text", "--status-warning", "--status-warning-text",
  "--status-danger", "--status-danger-text", "--status-info", "--status-info-text",
  "--success", "--warning", "--info", "--overlay",
  "--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5",
];

describe("token warna", () => {
  it("setiap token wajib ada di light dan dark", () => {
    for (const name of REQUIRED) {
      expect(dark[name], `dark ${name}`).toBeTruthy();
      expect(light[name], `light ${name}`).toBeTruthy();
    }
  });

  it("light dan dark mendefinisikan himpunan token yang sama", () => {
    expect(Object.keys(light).sort()).toEqual(Object.keys(dark).sort());
  });

  it("nilai warna bisa diurai", () => {
    for (const theme of [dark, light]) {
      for (const name of REQUIRED) {
        const value = theme[name]!;
        if (value.startsWith("var(")) continue;
        expect(() => parseColor(value), name).not.toThrow();
      }
    }
  });

  it("tidak memakai aksen lama (hijau #10a37f atau terakota) dan Fraunces", () => {
    expect(css).not.toMatch(/#10a37f|#c2410c|fraunces/i);
  });
});

const TEXT_PAIRS: Array<[string, string, string]> = [
  ["foreground", "--fg", "--bg"],
  ["foreground di atas surface", "--fg", "--bg-elev"],
  ["foreground di atas surface-2", "--fg", "--bg-elev-2"],
  ["label sekunder di atas background", "--muted", "--bg"],
  ["label sekunder di atas surface", "--muted", "--bg-elev"],
  ["label sekunder di atas surface-2 (segmen tidak terpilih)", "--muted", "--bg-elev-2"],
  ["tautan di atas background", "--accent-link", "--bg"],
  ["tautan di atas surface", "--accent-link", "--bg-elev"],
  ["teks di atas tombol primary", "--primary-foreground", "--primary"],
  ["teks di atas tombol destructive", "--destructive-foreground", "--destructive"],
  ["teks bahaya di atas background", "--destructive-text", "--bg"],
  ["teks bahaya di atas surface", "--destructive-text", "--bg-elev"],
  ["teks sukses di atas background", "--status-success-text", "--bg"],
  ["teks sukses di atas surface", "--status-success-text", "--bg-elev"],
  ["teks peringatan di atas background", "--status-warning-text", "--bg"],
  ["teks peringatan di atas surface", "--status-warning-text", "--bg-elev"],
];

/** Badge/banner status: teks di atas tint transparan (token *-bg) yang dilapis di atas background atau surface. */
function contrastOnTint(vars: Record<string, string>, fg: string, tint: string, base: string): number {
  const baseColor = parseColor(vars[base]!);
  const tinted = over(parseColor(vars[tint]!), baseColor);
  const foreground = over(parseColor(vars[fg]!), tinted);
  const [hi, lo] = [luminance(foreground), luminance(tinted)].sort((a, b) => b - a);
  return (hi! + 0.05) / (lo! + 0.05);
}

const TINT_PAIRS: Array<[string, string, string]> = [
  ["sukses", "--status-success-text", "--status-success-bg"],
  ["peringatan", "--status-warning-text", "--status-warning-bg"],
  ["bahaya", "--status-danger-text", "--status-danger-bg"],
  ["info", "--status-info-text", "--status-info-bg"],
];

describe("kontras teks status di atas tint (WCAG 4.5:1)", () => {
  for (const [themeName, theme] of [["dark", dark], ["light", light]] as const) {
    for (const [label, fg, tint] of TINT_PAIRS) {
      for (const base of ["--bg", "--bg-elev"]) {
        it(`${themeName}: ${label} di atas ${base}`, () => {
          expect(contrastOnTint(theme, fg, tint, base)).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }
});

describe("kontras teks (WCAG 4.5:1)", () => {
  for (const [themeName, theme] of [["dark", dark], ["light", light]] as const) {
    for (const [label, fg, bg] of TEXT_PAIRS) {
      it(`${themeName}: ${label}`, () => {
        expect(contrast(theme, fg, bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("batas kontrol interaktif minimal 3:1 terhadap background", () => {
    for (const theme of [dark, light]) expect(contrast(theme, "--border-emphasis", "--bg")).toBeGreaterThanOrEqual(3);
  });

  it("isi tombol primary terlihat minimal 3:1 terhadap background", () => {
    for (const theme of [dark, light]) expect(contrast(theme, "--primary", "--bg")).toBeGreaterThanOrEqual(3);
  });
});
