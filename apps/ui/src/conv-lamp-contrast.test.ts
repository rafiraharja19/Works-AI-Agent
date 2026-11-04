import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * N14b-90 (gerbang R11): titik "menunggu jawaban" di Recents harus tetap >= 3:1 (WCAG 1.4.11) terhadap
 * permukaan sidebar, bahkan pada opasitas terendah kedip. Nilai dibaca dari styles.css, bukan ditulis ulang.
 */
const css = readFileSync(new URL("./styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

type Rgb = [number, number, number];

function vars(selector: RegExp): Record<string, string> {
  const match = css.match(selector);
  if (!match) throw new Error(`blok CSS tidak ditemukan: ${selector}`);
  const out: Record<string, string> = {};
  for (const [, name, value] of match[1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[name!] = value!.trim();
  return out;
}

const themes = {
  dark: vars(/:root,\s*:root\[data-theme="dark"\]\s*\{([^}]*)\}/),
  light: vars(/:root\[data-theme="light"\]\s*\{([^}]*)\}/),
};

function hex(value: string): Rgb {
  const m = value.trim().match(/^#([0-9a-f]{6})$/i);
  if (!m) throw new Error(`bukan hex 6 digit: ${value}`);
  const h = m[1]!;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

const lin = (c: number) => ((c / 255) <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: Rgb) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const blend = (fg: Rgb, bg: Rgb, a: number): Rgb => [0, 1, 2].map((i) => fg[i]! * a + bg[i]! * (1 - a)) as Rgb;
function ratio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const rule = css.match(/\.conv-lamp--awaiting_input\s*\{([^}]*)\}/);
const dotToken = rule?.[1]?.match(/background:\s*var\((--[\w-]+)\)/)?.[1];
const floor = Number(css.match(/@keyframes conv-lamp-blink\s*\{[\s\S]*?50%\s*\{\s*opacity:\s*([\d.]+)/)?.[1]);

describe("titik lampu awaiting_input saat kedip (>= 3:1)", () => {
  it("terbaca dari CSS", () => {
    expect(dotToken).toBeTruthy();
    expect(floor).toBeGreaterThan(0);
    expect(floor).toBeLessThanOrEqual(1);
  });

  for (const [name, theme] of Object.entries(themes)) {
    for (const surface of ["--bg-elev", "--bg-elev-2"]) {
      it(`${name}: opasitas terendah ${floor} di atas ${surface}`, () => {
        const bg = hex(theme[surface]!);
        const dot = hex(theme[dotToken!]!);
        expect(ratio(blend(dot, bg, floor), bg)).toBeGreaterThanOrEqual(3);
      });
    }
  }
});
