import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** I-03: baris Done tanpa opasitas; teks `muted-foreground` di atas `grouped-card` harus ≥ 4,5:1 di tiap tema. */
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const vars = (selector: RegExp) => Object.fromEntries([...css.match(selector)![1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
const themes = {
  dark: vars(/:root,\s*:root\[data-theme="dark"\]\s*\{([^}]*)\}/),
  light: vars(/:root\[data-theme="light"\]\s*\{([^}]*)\}/),
  "tasku-light": vars(/:root\[data-theme="tasku-light"\]\s*\{([^}]*)\}/),
};
const parse = (raw: string): number[] => {
  const hex = raw.match(/^#([0-9a-f]{6})$/i);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1]!.slice(i, i + 2), 16)).concat(1);
  const fn = raw.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/)!;
  return [Number(fn[1]), Number(fn[2]), Number(fn[3]), fn[4] === undefined ? 1 : Number(fn[4])];
};
const lum = ([r, g, b]: number[]) => [r!, g!, b!].map((c) => ((c / 255) <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i]!, 0);
function resolve(t: Record<string, string>, name: string): string {
  const alias = t[name]!.match(/^var\((--[\w-]+)\)$/);
  return alias ? resolve(t, alias[1]!) : t[name]!;
}

describe("kontras baris Done di Inbox", () => {
  for (const [name, t] of Object.entries(themes)) {
    it(`muted di atas grouped-card ≥ 4,5:1 (${name})`, () => {
      const bg = parse(resolve(t, "--grouped-card"));
      const fg = parse(resolve(t, "--muted"));
      const a = fg[3]!;
      const mixed = [0, 1, 2].map((i) => fg[i]! * a + bg[i]! * (1 - a));
      const [hi, lo] = [lum(mixed), lum(bg)].sort((x, y) => y - x);
      expect((hi! + 0.05) / (lo! + 0.05)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
