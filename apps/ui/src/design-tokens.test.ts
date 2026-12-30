import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Menjaga token desain di styles.css (docs/design/works-design.md §2–§5 dan Lampiran A A2.2): setiap token ada di light dan dark,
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
const taskuLight = block(/:root\[data-theme="tasku-light"\]\s*\{([^}]*)\}/);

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

/** Selesaikan `var(--x)` (satu tingkat alias) ke nilai warna. */
function resolve(vars: Record<string, string>, name: string): string {
  const value = vars[name]!;
  const alias = value.match(/^var\((--[\w-]+)\)$/);
  return alias ? vars[alias[1]!]! : value;
}

function contrast(vars: Record<string, string>, fg: string, bg: string): number {
  const background = parseColor(resolve(vars, bg));
  const foreground = over(parseColor(resolve(vars, fg)), background);
  const [hi, lo] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (hi! + 0.05) / (lo! + 0.05);
}

const REQUIRED = [
  "--bg", "--bg-elev", "--bg-elev-2", "--card", "--pop", "--pop-hl", "--fg", "--muted", "--tertiary", "--border", "--border-strong", "--border-emphasis",
  "--accent", "--accent-link", "--accent-foreground", "--primary", "--primary-foreground",
  "--destructive", "--destructive-foreground", "--destructive-text",
  "--status-success", "--status-success-text", "--status-warning", "--status-warning-text",
  "--status-danger", "--status-danger-text", "--status-info", "--status-info-text",
  "--success", "--warning", "--info", "--overlay",
  "--chart-1", "--chart-2", "--chart-3", "--chart-4", "--chart-5",
  "--code-match-bg", "--code-match-active-bg", "--code-match-active-fg", "--code-match-active-ring",
  "--code-line-highlight-bg", "--code-line-highlight-bar",
  "--shell", "--shell-hover", "--shell-selected", "--chat-bg", "--chat-fg", "--chat-surface",
  "--ctl-line", "--code-inline-bg", "--surface-fill",
];

describe("token warna", () => {
  it("setiap token wajib ada di light dan dark", () => {
    for (const name of REQUIRED) {
      expect(dark[name], `dark ${name}`).toBeTruthy();
      expect(light[name], `light ${name}`).toBeTruthy();
      expect(taskuLight[name], `tasku-light ${name}`).toBeTruthy();
    }
  });

  it("light dan dark mendefinisikan himpunan token yang sama", () => {
    expect(Object.keys(light).sort()).toEqual(Object.keys(dark).sort());
    expect(Object.keys(taskuLight).sort()).toEqual(Object.keys(light).sort());
  });

  it("nilai warna bisa diurai", () => {
    for (const theme of [dark, light, taskuLight]) {
      for (const name of REQUIRED) {
        const value = theme[name]!;
        if (value.startsWith("var(")) continue;
        expect(() => parseColor(value), name).not.toThrow();
      }
    }
  });

  it("tidak memakai aksen lama (hijau #10a37f atau terakota) dan Fraunces", () => {
    const withoutTasku = css.replace(/:root\[data-theme="tasku-light"\][^{]*\{[^}]*\}/g, ""); // terakota sah hanya di tema Tasku light
    expect(withoutTasku).not.toMatch(/#10a37f|#c2410c|fraunces/i);
    expect(css).not.toMatch(/#10a37f|fraunces/i);
  });
});

const TEXT_PAIRS: Array<[string, string, string]> = [
  ["foreground", "--fg", "--bg"],
  ["foreground di atas surface", "--fg", "--bg-elev"],
  ["foreground di atas surface-2", "--fg", "--bg-elev-2"],
  ["foreground di atas pop", "--fg", "--pop"],
  ["foreground di atas pop-hl", "--fg", "--pop-hl"],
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
  const baseColor = parseColor(resolve(vars, base));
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
  ["pro", "--status-pro-text", "--status-pro-bg"],
  ["pil destruktif", "--destructive-text", "--status-danger-bg"],
];

describe("kontras teks status di atas tint (WCAG 4.5:1)", () => {
  for (const [themeName, theme] of [["dark", dark], ["light", light], ["tasku-light", taskuLight]] as const) {
    for (const [label, fg, tint] of TINT_PAIRS) {
      for (const base of ["--bg", "--bg-elev", "--surface-fill"]) {
        it(`${themeName}: ${label} di atas ${base}`, () => {
          expect(contrastOnTint(theme, fg, tint, base)).toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  }
});

it("tint status: gelap .18, terang .12 (works-design.md §2)", () => {
  for (const name of ["success", "warning", "danger", "info"]) {
    expect(parseColor(dark[`--status-${name}-bg`]!)[3], name).toBe(0.18);
    expect(parseColor(light[`--status-${name}-bg`]!)[3], name).toBe(0.12);
  }
});

it("tint aksen: gelap monokrom .12 (K28-1 Opsi A), terang tetap 12% accent-link", () => {
  expect(parseColor(dark["--accent-soft-bg"]!)).toEqual([255, 255, 255, 0.12]);
  for (const theme of [light, taskuLight]) expect(theme["--accent-soft-bg"]).toBe("color-mix(in oklab, var(--accent-link) 12%, transparent)");
});

describe("pil destruktif: text-destructive-text di atas bg-destructive/15 (WCAG 4.5:1)", () => {
  for (const [themeName, theme] of [["dark", dark], ["light", light], ["tasku-light", taskuLight]] as const) {
    for (const base of ["--bg", "--bg-elev"]) {
      it(`${themeName}: di atas ${base}`, () => {
        const [r, g, b] = parseColor(theme["--destructive"]!);
        const withTint = { ...theme, "--tmp-tint": `rgba(${r}, ${g}, ${b}, 0.15)` };
        expect(contrastOnTint(withTint, "--destructive-text", "--tmp-tint", base)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe("kontras teks (WCAG 4.5:1)", () => {
  for (const [themeName, theme] of [["dark", dark], ["light", light], ["tasku-light", taskuLight]] as const) {
    for (const [label, fg, bg] of TEXT_PAIRS) {
      it(`${themeName}: ${label}`, () => {
        expect(contrast(theme, fg, bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("batas kontrol interaktif minimal 3:1 terhadap background", () => {
    for (const theme of [dark, light, taskuLight]) expect(contrast(theme, "--border-emphasis", "--bg")).toBeGreaterThanOrEqual(3);
  });

  it("Switch: trek mati/nyala >= 3:1 terhadap background dan surface, bulatan >= 3:1 terhadap trek nyala (WCAG 1.4.11)", () => {
    for (const theme of [dark, light, taskuLight]) {
      for (const base of ["--bg", "--bg-elev"]) {
        expect(contrast(theme, "--switch-off", base), `off/${base}`).toBeGreaterThanOrEqual(3);
        expect(contrast(theme, "--switch-on", base), `on/${base}`).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(theme, "--switch-knob", "--switch-on")).toBeGreaterThanOrEqual(3);
    }
  });

  it("isi tombol primary terlihat minimal 3:1 terhadap background", () => {
    for (const theme of [dark, light, taskuLight]) expect(contrast(theme, "--primary", "--bg")).toBeGreaterThanOrEqual(3);
  });
});

/** Tahap E1 (works-design.md §2 dan §2.0): permukaan shell, percakapan, dan garis kontrol. */
describe("shell dan percakapan (works-design.md §2.0)", () => {
  for (const [themeName, theme] of [["dark", dark], ["light", light], ["tasku-light", taskuLight]] as const) {
    it(`${themeName}: teks minimal 4,5:1 di permukaan shell, percakapan, dan sorotan`, () => {
      for (const bg of ["--shell", "--shell-hover", "--shell-selected", "--chat-surface", "--surface-fill"]) {
        for (const fg of ["--fg", "--muted"]) expect(contrast(theme, fg, bg), `${fg}/${bg}`).toBeGreaterThanOrEqual(4.5);
      }
      for (const bg of ["--chat-bg", "--chat-surface", "--bg-elev-2", "--code-inline-bg"]) {
        expect(contrast(theme, "--chat-fg", bg), bg).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`${themeName}: teks percakapan tidak lebih tajam daripada teks sidebar`, () => {
      expect(contrast(theme, "--chat-fg", "--chat-bg")).toBeLessThanOrEqual(contrast(theme, "--fg", "--shell"));
    });

    it(`${themeName}: garis kontrol minimal 3:1 di atas bg, percakapan, dan kartunya`, () => {
      for (const bg of ["--bg", "--chat-bg", "--chat-surface"]) expect(contrast(theme, "--ctl-line", bg), bg).toBeGreaterThanOrEqual(3);
    });
  }

  it("kartu Session rail: hanya tema terang biasa sewarna sidebar, teks di dalamnya tetap >= 4,5:1", () => {
    const rule = /@media not all and \(prefers-contrast: more\)\s*\{\s*:root\[data-theme="light"\]:not\(\[data-contrast="more"\]\) \[data-rail-slot\]\s*\{([^}]*)\}/;
    const rail = block(rule);
    expect(rail).toEqual({ "--chat-surface": "var(--shell)", "--surface-fill": "var(--shell-selected)", "--bg-elev-2": "var(--shell-selected)" });
    const scoped = { ...light, ...rail };
    for (const bg of ["--chat-surface", "--surface-fill", "--bg-elev-2"]) {
      expect(resolve(scoped, bg), bg).not.toBe(resolve(light, "--chat-bg"));
      for (const fg of ["--fg", "--muted", "--accent-link", "--destructive-text", "--status-success-text", "--status-warning-text", "--status-danger-text", "--status-info-text"]) {
        expect(contrast(scoped, fg, bg), `${fg}/${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(resolve(scoped, "--surface-fill")).not.toBe(resolve(scoped, "--chat-surface"));
  });

  it("utilitas bg-surface memakai --surface-fill agar sorotan tetap terlihat saat --bg-elev putih", () => {
    expect(css).toContain("--color-surface: var(--surface-fill);");
    for (const bg of ["--bg", "--bg-elev"]) expect(resolve(light, "--surface-fill"), bg).not.toBe(resolve(light, bg));
  });
});

/** 14b.6a: bentuk, lapisan, dan referensi variabel. Setiap var(--x) di src harus terdefinisi, dan tiga radius + skala z hanya lewat token. */
const sources: Record<string, string> = {
  ...(import.meta.glob(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}", "!./routeTree.gen.ts"], { query: "?raw", import: "default", eager: true }) as Record<string, string>),
  "./styles.css": css, // vitest mengosongkan ?raw untuk .css, jadi dibaca langsung di atas
};
const defined = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]!));
const SET_AT_RUNTIME = /^--(radix-|composer-favicon$|reading-font-size$|font-code-user$|works-bg$|works-fg$|tw-|spacing$|animate-)/; // diisi komponen/iframe saat jalan atau milik pustaka

describe("referensi variabel CSS", () => {
  it("setiap var(--x) di src terdefinisi (kecuali yang diisi saat jalan)", () => {
    const missing: string[] = [];
    for (const [file, text] of Object.entries(sources)) {
      for (const [, name] of text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (!defined.has(name!) && !SET_AT_RUNTIME.test(name!)) missing.push(`${file}: ${name}`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it("tema diagram Mermaid hanya merujuk token yang ada", () => {
    const text = sources["./components/chat-artifact-diagram.tsx"]!;
    for (const [, name] of text.matchAll(/token\("(--[\w-]+)"\)/g)) expect(defined.has(name!), name).toBe(true);
  });
});

describe("radius dan skala z", () => {
  it("tiga radius: kontrol 8, kartu 12, composer/bubble 16", () => {
    const radius = (name: string) => css.split("\n").find((line) => line.trim().startsWith(`${name}:`))?.split(":")[1]?.replace("px;", "").trim();
    expect([radius("--radius-md"), radius("--radius-lg"), radius("--radius-xl"), radius("--radius-2xl")]).toEqual(["8", "12", "12", "16"]);
  });

  it("pesan lint radius di eslint.config.js cocok dengan nilai token", () => {
    const lint = readFileSync(new URL("../eslint.config.js", import.meta.url), "utf8");
    const message = lint.match(/message: "Radius arbitrer dilarang[^"]*"/)?.[0];
    expect(message).toBeDefined();
    const pairs = [...message!.matchAll(/rounded-(\w+) (\d+)px/g)];
    expect(pairs.length).toBeGreaterThanOrEqual(7);
    for (const [, name, px] of pairs) {
      expect(css.match(new RegExp(String.raw`--radius-${name}:\s*(\d+)px`))?.[1], `rounded-${name}`).toBe(px);
    }
  });

  it("ChatCalc (R5): simbol hijau dark, simbol biru terang, dan label chip --muted terang lolos kontras 4.5:1 di atas --bg", () => {
    expect(contrast(dark, "--status-success-text", "--bg")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(light, "--accent-link", "--bg")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(light, "--muted", "--bg")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(taskuLight, "--muted", "--bg")).toBeGreaterThanOrEqual(4.5);
  });

  it("tautan markdown chat memakai token accent-link (N14b-35), bukan primary", () => {
    const markdown = readFileSync(new URL("./components/chat-markdown.tsx", import.meta.url), "utf8");
    expect(markdown).toContain("[&_a]:text-accent-link");
    expect(markdown).not.toContain("[&_a]:text-primary");
    expect(contrast(dark, "--accent-link", "--bg")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(light, "--accent-link", "--bg")).toBeGreaterThanOrEqual(4.5);
  });

  it("styles.css tidak memakai border-radius piksel mentah", () => {
    const raw = [...css.matchAll(/border-radius:\s*([^;]+);/g)].map((match) => match[1]!.trim()).filter((value) => /^\d+px$/.test(value) && value !== "0px");
    expect(raw).toEqual([]);
  });

  it("skala z-index bertoken: tujuh tingkat, tanpa z-<angka> di kelas dan tanpa z-index angka di CSS", () => {
    for (const name of ["--z-base", "--z-raised", "--z-rail", "--z-sidechat", "--z-menu", "--z-modal", "--z-toast"]) expect(defined.has(name), name).toBe(true);
    const raw = Object.entries(sources).flatMap(([file, text]) => [...text.matchAll(/(?<![\w-])-?z-(\[[^\]]+\]|\d+|auto)(?![\w-])/g)].map((match) => `${file}: ${match[0]}`));
    expect(raw).toEqual([]);
    expect(css).not.toMatch(/z-index:\s*\d/);
    const used = Object.entries(sources).flatMap(([, text]) => [...text.matchAll(/z-\(--(z-[\w-]+)\)/g)].map((match) => `--${match[1]}`));
    expect([...new Set(used)].filter((name) => !defined.has(name))).toEqual([]);
  });

  it("tumpukan: base < raised < rail = sidechat < modal < menu < toast", () => {
    const z = (name: string) => Number(new RegExp(name + String.raw`:\s*(\d+);`).exec(css)![1]);
    const order = ["--z-base", "--z-raised", "--z-rail", "--z-modal", "--z-menu", "--z-toast"].map(z);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
    expect(z("--z-sidechat")).toBe(z("--z-rail"));
  });
});

/** 4.8: kelas warna kustom Works (composer, send, surface, chat-bubble) yang dipakai harus punya --color-* di styles.css. */
describe("pemeriksa token", () => {
  it("setiap kelas warna token Works yang dipakai terdefinisi", () => {
    const missing: string[] = [];
    for (const [file, text] of Object.entries(sources)) {
      if (file.endsWith(".css")) continue;
      for (const [, name] of text.matchAll(/(?<![\w-])(?:[\w[\]-]+:)*!?(?:text|bg|border|ring|fill|stroke|from|to|via|outline|divide|decoration|placeholder)-((?:composer|send|surface|chat-bubble)[\w-]*)/g)) {
        if (!defined.has(`--color-${name!}`)) missing.push(`${file}: ${name}`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it("composer-muted terdefinisi dan terbaca (>= 4.5:1) di atas latar composer, terang dan gelap", () => {
    expect(css).toMatch(/--color-composer-muted:\s*var\(--muted\)/);
    for (const theme of [dark, light, taskuLight]) expect(contrast(theme, "--muted", "--chat-surface")).toBeGreaterThanOrEqual(4.5);
    expect(css).toMatch(/--color-composer:\s*var\(--chat-surface\)/);
  });

  it("daftar --text-* di styles.css sama dengan ukuran font di lib/utils.ts", () => {
    const fromCss = [...css.matchAll(/--text-([\w-]+):/g)].map((match) => match[1]!).filter((name) => !name.endsWith("--line-height") && !name.endsWith("--font-weight"));
    const utils = readFileSync(new URL("./lib/utils.ts", import.meta.url), "utf8");
    const fromUtils = [...utils.match(/"font-size":\s*\[\{\s*text:\s*\[([^\]]*)\]/)![1]!.matchAll(/"([\w-]+)"/g)].map((match) => match[1]!);
    expect([...new Set(fromCss)].sort()).toEqual([...fromUtils].sort());
  });
});

describe("CSS mati dan font", () => {
  it("selector yang tidak dipakai komponen sudah dihapus", () => {
    for (const name of [".cursor::after", ".logo-cursor", ".typewriter-cursor", ".marquee", ".reveal", ".theme-anim", "pulse-dot", ".stat-pill", ".article-card", ".hover-link"]) {
      expect(css.includes(name), name).toBe(false);
    }
  });

  it("jawaban memakai serif lokal (Source Serif 4) dengan cadangan serif", () => {
    expect(css).toMatch(/--font-serif:\s*"Source Serif 4"/);
    expect(css).toMatch(/font-family:\s*"Source Serif 4"[\s\S]*?\/fonts\/source-serif-4\.woff2/);
  });

  it("scrollbar tipis global: 8 px, thumb 4 px, tanpa panah", () => {
    expect(css).toMatch(/::-webkit-scrollbar\s*\{[^}]*width:\s*8px/);
    expect(css).toMatch(/::-webkit-scrollbar-button\s*\{[^}]*display:\s*none/);
    // N14b-36: `scrollbar-width` di `*` mematikan pseudo-elemen webkit di Chromium (panah muncul lagi).
    expect(css).not.toMatch(/^\*\s*\{[^}]*scrollbar-(width|color)/m);
  });
});

/** 14b.6b: tipografi hanya lewat token; berat huruf hanya 400 dan 600. */
describe("tipografi bertoken", () => {
  const classNames = Object.entries(sources).filter(([file]) => file.endsWith(".tsx") || file.endsWith(".ts"));

  it("tanpa text-xs/sm/base/lg/xl/2xl/3xl bawaan Tailwind", () => {
    const found = classNames.flatMap(([file, text]) => [...text.matchAll(/(?<![\w-])text-(xs|sm|base|lg|xl|2xl|3xl)(?![\w-])/g)].map((match) => `${file}: ${match[0]}`));
    expect(found).toEqual([]);
  });

  it("tanpa font-weight 700 (font-bold dst.); 500 (font-medium) diizinkan mengikuti mockup 14b", () => {
    const found = classNames.flatMap(([file, text]) => [...text.matchAll(/(?<![\w-])font-(bold|extrabold|black|light|thin)(?![\w-])/g)].map((match) => `${file}: ${match[0]}`));
    expect(found).toEqual([]);
    expect([...css.matchAll(/font-weight:\s*([^;]+);/g)].map((match) => match[1]!.trim()).filter((value) => !["400", "500", "600", "200 900"].includes(value))).toEqual([]);
    expect(css).toContain("--text-toolbar-title--font-weight: 500;");
  });

  it("token em untuk kode sebaris ada", () => {
    expect(defined.has("--text-inline")).toBe(true);
    expect(defined.has("--text-initial")).toBe(true);
  });
});

/** 14b.6d: permukaan, bayangan, dan overlay hanya lewat token. */
describe("permukaan dan bayangan bertoken", () => {
  const tsx = Object.entries(sources).filter(([file]) => file.endsWith(".tsx"));

  it("tanpa bg-white/bg-black/bg-secondary/bg-muted dan shadow bawaan Tailwind", () => {
    const found = tsx.flatMap(([file, text]) => [...text.matchAll(/(?<![\w-])(bg-(white|black|secondary|muted)|shadow-(sm|md|lg|xl|2xl|\[))(?![\w-])/g)].map((match) => `${file}: ${match[0]}`));
    expect(found).toEqual([]);
  });

  it("latar putih dan hitam tetap punya token di kedua tema", () => {
    for (const theme of [dark, light, taskuLight]) {
      expect(theme["--paper"]).toBe("#ffffff");
      expect(theme["--scrim"]).toBe("#000000");
    }
  });

  it("hanya tiga token bayangan", () => {
    expect([...css.matchAll(/^\s*(--shadow-[\w-]+):/gm)].map((match) => match[1]).sort()).toEqual(["--shadow-popover", "--shadow-window"]);
  });
});

/** 14b.6g: placeholder berupa contoh nyata, bukan "e.g. ...". */
describe("placeholder", () => {
  it("tidak memakai awalan e.g. / for example", () => {
    const found = Object.entries(sources).flatMap(([file, text]) => [...text.matchAll(/placeholder=(?:"([^"]*)"|\{"([^"]*)"\})/g)].filter((match) => /^\s*(e\.g\.?|eg\.?|for example)\b/i.test(match[1] ?? match[2] ?? "")).map((match) => `${file}: ${match[0]}`));
    expect(found).toEqual([]);
  });
});

describe("radius (11.2d)", () => {
  it("setiap kelas rounded-* di src memetakan ke token --radius-* yang terdefinisi", () => {
    const tokens = new Set([...css.matchAll(/--radius-([\w-]+)\s*:/g)].map((m) => m[1]!));
    const allowed = new Set([...tokens, "none"]);
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name))
          for (const [, name] of readFileSync(path, "utf8").matchAll(/(?<![\w-])rounded(?:-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?-([a-z0-9]+)(?![\w-])/g))
            if (!allowed.has(name!)) bad.push(`${path.replace(root, "")}: rounded-${name}`);
      }
    };
    const root = fileURLToPath(new URL(".", import.meta.url));
    walk(root);
    expect(bad).toEqual([]);
  });
});

/** P27: tema Tasku light (docs/design/tasku-light/laporan.md §2-§4). */
describe("Tasku light", () => {
  it("nilai kunci sesuai keputusan pemilik", () => {
    expect(taskuLight["--bg"]).toBe("#f3ecdc");
    expect(taskuLight["--bg-elev"]).toBe("#faf3e1");
    expect(taskuLight["--grouped-card"]).toBe("#fffaee");
    expect(taskuLight["--accent"]).toBe("#c2410c");
    expect(taskuLight["--primary"]).toBe("#c2410c");
    expect(taskuLight["--accent-link"]).toBe("#a8360a");
  });
  it("aksen tunggal: teal hanya untuk status info", () => {
    for (const [name, value] of Object.entries(taskuLight)) {
      if (value.toLowerCase() === "#0e7490") expect(name).toBe("--status-info");
    }
  });
  it("tautan di atas card dan di atas tint 12% >= 4.5:1", () => {
    expect(contrast(taskuLight, "--accent-link", "--card")).toBeGreaterThanOrEqual(4.5);
    const tinted = { ...taskuLight, "--tmp-tint": "rgba(194, 65, 12, 0.12)" };
    expect(contrastOnTint(tinted, "--accent-link", "--tmp-tint", "--bg")).toBeGreaterThanOrEqual(4.5);
  });
  it("batas kontrol >= 3:1 di atas card; disabled >= 4.5:1; teks tombol disabled", () => {
    expect(contrast(taskuLight, "--border-emphasis", "--card")).toBeGreaterThanOrEqual(3);
    expect(contrast(taskuLight, "--disabled-fg", "--disabled-bg")).toBeGreaterThanOrEqual(4.5);
  });
  it("kontras lebih: blok ada untuk atribut dan media query, nilai sama", () => {
    const attr = block(/:root\[data-theme="tasku-light"\]\[data-contrast="more"\]\s*\{([^}]*)\}/);
    const media = block(/@media \(prefers-contrast: more\)\s*\{[\s\S]*?:root\[data-theme="tasku-light"\]\s*\{([^}]*)\}/);
    expect(media).toEqual(attr);
    const high = { ...taskuLight, ...attr };
    expect(high["--accent-link"]).toBe("#8f2f09");
    expect(contrast(high, "--muted", "--bg")).toBeGreaterThanOrEqual(7);
    expect(contrast(high, "--accent-link", "--bg")).toBeGreaterThanOrEqual(6.5);
  });
  it("selektor kontras gelap tidak menjangkau Tasku light", () => {
    expect(css).not.toMatch(/:not\(\[data-theme="light"\]\)/);
  });
});

/** 38.2v (pemilik 2026-12-30): hanya tema gelap biasa yang memberi AppSidebar warna sendiri; `--shell` tema lain dan sidebar Settings tetap. */
describe("warna AppSidebar (works-design.md §2)", () => {
  const rule = () =>
    block(/@media not all and \(prefers-contrast: more\)\s*\{\s*:root:not\(\[data-theme="light"\], \[data-theme="tasku-light"\], \[data-contrast="more"\]\) \.app-sidebar-surface\s*\{([^}]*)\}/);

  it("gelap: #0a0a0a, teks >= 4,5:1 dan kontrol >= 3:1 di atasnya", () => {
    const side = rule();
    expect(side["--app-sidebar"]).toBe("#0a0a0a");
    const scoped = { ...dark, ...side };
    for (const bg of ["--shell", "--shell-hover", "--shell-selected"]) {
      for (const fg of ["--fg", "--muted"]) expect(contrast(scoped, fg, bg), `${fg}/${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const fg of ["--ctl-line", "--border-emphasis"]) expect(contrast(scoped, fg, "--shell"), fg).toBeGreaterThanOrEqual(3);
    for (const bg of ["--shell-hover", "--shell-selected"]) expect(resolve(scoped, bg), bg).not.toBe(resolve(scoped, "--shell"));
    expect(side["--border"]).toBe("var(--border-strong)");
  });

  it("terang, tasku-light, dan --shell sidebar Settings tidak berubah", () => {
    expect([light["--shell"], light["--shell-hover"], light["--shell-selected"]]).toEqual(["#f5f5f5", "#efefef", "#eaeaea"]);
    expect([taskuLight["--shell"], taskuLight["--shell-hover"], taskuLight["--shell-selected"]]).toEqual(["#f3ecdc", "#ece3cd", "#e9dfc8"]);
    expect([dark["--shell"], dark["--shell-hover"], dark["--shell-selected"]]).toEqual(["#2a2a2a", "#303030", "#353535"]);
    expect(css).not.toContain("data-swap");
    const settings = readFileSync(new URL("./routes/settings.tsx", import.meta.url), "utf8");
    expect(settings).not.toContain("app-sidebar-surface");
  });
});

/** Fase 28.1: palet tema gelap Orca Dark & matriks kontras WCAG 2.x (docs/design/works-design.md §2.1). */
describe("Orca Dark (Fase 28.1, works-design.md §2.1)", () => {
  const DARK_SURFACES = ["--bg", "--bg-elev", "--bg-elev-2", "--pop-hl", "--selected"] as const;

  it("--selected: gelap #353535; terang #eaeaea (§2 2026-12-23), tasku-light = var(--bg-elev-2)", () => {
    expect(light["--selected"]).toBe("#eaeaea");
    expect(taskuLight["--selected"]).toBe("var(--bg-elev-2)");
    expect(css).toContain("--color-selected: var(--selected);");
  });

  it("--border-emphasis di atas --selected hanya 2.59:1 (indikator non-teks): klaim >= 3:1 terbatas pada --bg/--bg-elev/--bg-elev-2", () => {
    const ratio = contrast(dark, "--border-emphasis", "--selected");
    expect(ratio).toBeGreaterThan(2.5);
    expect(ratio).toBeLessThan(3);
  });

  it("nilai seluruh token gelap sesuai tabel pemetaan §2.1.2", () => {
    const expected: Record<string, string> = {
      "--bg": "#0a0a0a",
      "--bg-elev": "#171717",
      "--bg-elev-2": "#262626",
      "--card": "#171717",
      "--pop": "#171717",
      "--pop-hl": "#262626",
      "--grouped-bg": "var(--bg)",
      "--grouped-card": "var(--card)",
      "--fg": "#f0f0f0",
      "--muted": "#acacac",
      "--tertiary": "rgba(240, 240, 240, 0.67)",
      "--border": "rgba(255, 255, 255, 0.08)",
      "--border-strong": "rgba(255, 255, 255, 0.16)",
      "--selected": "#353535",
      "--border-emphasis": "#737373",
      "--switch-on": "var(--accent)",
      "--switch-off": "#737373",
      "--switch-knob": "#171717",
      "--accent": "#e5e5e5",
      "--accent-link": "#e5e5e5",
      "--accent-foreground": "#171717",
      "--accent-rgb": "229, 229, 229",
      "--accent-soft-bg": "rgba(255, 255, 255, 0.12)",
      "--primary": "#e5e5e5",
      "--primary-foreground": "#171717",
      "--destructive": "#ff6568",
      "--destructive-foreground": "#450a0a",
      "--destructive-text": "#ff7a72",
      "--overlay": "rgba(0, 0, 0, 0.72)",
      "--disabled-fg": "#9e9e9e",
      "--disabled-bg": "#171717",
      "--code-bg": "#111111",
      "--code-fg": "#f0f0f0",
    };
    for (const [name, value] of Object.entries(expected)) expect(dark[name], name).toBe(value);
  });

  it("matriks §2.1.3 A: teks (--fg, --muted, --tertiary, --disabled-fg) >= 4.5:1 di semua 5 permukaan gelap", () => {
    for (const fg of ["--fg", "--muted", "--tertiary", "--disabled-fg"]) {
      for (const bg of DARK_SURFACES) {
        expect(contrast(dark, fg, bg), `${fg} di ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("matriks §2.1.3 B: tombol primer, sekunder, destruktif (normal & hover/active /90) lulus AA", () => {
    expect(contrast(dark, "--primary-foreground", "--primary")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, "--primary", "--bg")).toBeGreaterThanOrEqual(3);
    expect(contrast(dark, "--primary", "--bg-elev")).toBeGreaterThanOrEqual(3);
    expect(contrast(dark, "--fg", "--bg-elev-2")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, "--fg", "--card")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark, "--destructive-foreground", "--destructive")).toBeGreaterThanOrEqual(4.5);

    const [dr, dg, db] = parseColor(dark["--destructive"]!);
    for (const base of ["--bg", "--bg-elev", "--bg-elev-2"]) {
      const withAlpha90 = { ...dark, "--tmp-d90": `rgba(${dr}, ${dg}, ${db}, 0.9)` };
      expect(contrastOnTint(withAlpha90, "--destructive-foreground", "--tmp-d90", base), `destructive/90 di ${base}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const bg of DARK_SURFACES) {
      expect(contrast(dark, "--destructive", bg), `--destructive non-teks di ${bg}`).toBeGreaterThanOrEqual(3);
      expect(contrast(dark, "--destructive-text", bg), `--destructive-text di ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("matriks §2.1.3 C: ikon, batas kontrol, border galat, dan Switch >= 3:1 (WCAG 1.4.11)", () => {
    for (const bg of DARK_SURFACES) expect(contrast(dark, "--muted", bg), `ikon --muted di ${bg}`).toBeGreaterThanOrEqual(3);
    for (const bg of ["--bg", "--bg-elev", "--bg-elev-2"]) expect(contrast(dark, "--border-emphasis", bg), `--border-emphasis di ${bg}`).toBeGreaterThanOrEqual(3);
    expect(contrast(dark, "--switch-knob", "--switch-on")).toBeGreaterThanOrEqual(3);
    expect(contrast(dark, "--switch-knob", "--switch-off")).toBeGreaterThanOrEqual(3);
  });

  it("matriks §2.1.3 D: tautan monokrom, tint lembut, dan pil/hover destruktif >= 4.5:1", () => {
    for (const bg of ["--bg", "--bg-elev", "--bg-elev-2"]) expect(contrast(dark, "--accent-link", bg), `--accent-link di ${bg}`).toBeGreaterThanOrEqual(4.5);
    for (const base of ["--bg", "--bg-elev"]) expect(contrastOnTint(dark, "--fg", "--accent-soft-bg", base), `--fg di --accent-soft-bg/${base}`).toBeGreaterThanOrEqual(4.5);
    const [dr, dg, db] = parseColor(dark["--destructive"]!);
    for (const alpha of [0.15, 0.1]) {
      for (const base of ["--bg", "--bg-elev", "--bg-elev-2"]) {
        const withTint = { ...dark, "--tmp-tint": `rgba(${dr}, ${dg}, ${db}, ${alpha})` };
        expect(contrastOnTint(withTint, "--destructive-text", "--tmp-tint", base), `destructive/${alpha} di ${base}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(css).toMatch(/:root:not\(\[data-theme="light"\],\s*\[data-theme="tasku-light"\]\)\s*:is\(\.chat-prose a,\s*a\.text-accent-link,\s*button\.text-accent-link\.hover\\:underline\)\s*\{[^}]*text-decoration:\s*underline/);
  });

  it("perbaikan §2.1.3 E #5 & #6: button.tsx tidak memakai active:bg-destructive/80 dan tidak ada text-destructive mentah", () => {
    const buttonSrc = sources["./components/ui/button.tsx"]!;
    expect(buttonSrc).not.toContain("active:bg-destructive/80");
    const rawTextDestructive = Object.entries(sources)
      .filter(([file]) => file.endsWith(".tsx") || file.endsWith(".ts"))
      .flatMap(([file, text]) => [...text.matchAll(/(?<![\w-])text-destructive(?![\w-])/g)].map((m) => `${file}: ${m[0]}`));
    expect(rawTextDestructive).toEqual([]);
  });

  it("kontras lebih dark: dinetralkan tanpa tint biru, atribut dan media query sama", () => {
    const attr = block(/:root\[data-contrast="more"\]:not\(\[data-theme="light"\],\s*\[data-theme="tasku-light"\]\)\s*\{([^}]*)\}/);
    const media = block(/@media \(prefers-contrast: more\)\s*\{[^{}]*:root:not\(\[data-theme="light"\],\s*\[data-theme="tasku-light"\]\)\s*\{([^}]*)\}/);
    expect(media).toEqual(attr);
    expect(attr["--muted"]).toBe("#d4d4d4");
    expect(attr["--border"]).toBe("#9e9e9e");
    expect(attr["--border-strong"]).toBe("#b8b8b8");
    expect(attr["--border-emphasis"]).toBe("#e5e5e5");
    expect(attr["--disabled-fg"]).toBe("#d4d4d4");
    expect(attr["--accent"]).toBe("#ffffff");
    expect(attr["--accent-link"]).toBe("#ffffff");
  });
});
