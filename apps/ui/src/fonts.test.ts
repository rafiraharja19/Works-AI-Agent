import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const uiRoot = fileURLToPath(new URL("..", import.meta.url));
const repoRoot = resolve(uiRoot, "../..");
const require = createRequire(import.meta.url);

const cssRaw = readFileSync(resolve(uiRoot, "src/styles.css"), "utf8");
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, "");
const pkg = JSON.parse(readFileSync(resolve(uiRoot, "package.json"), "utf8")) as {
  dependencies: Record<string, string>;
};
const notices = readFileSync(resolve(repoRoot, "THIRD_PARTY_NOTICES.md"), "utf8");

type FontFaceRule = {
  family: string;
  srcUrl: string;
  display: string;
  unicodeRange?: string;
};

function parseFontFaces(source: string): FontFaceRule[] {
  const rules: FontFaceRule[] = [];
  for (const match of source.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const body = match[1]!;
    const family = body.match(/font-family\s*:\s*["']([^"']+)["']/)?.[1];
    const srcUrl = body.match(/src\s*:\s*url\(["']?([^"')]+)["']?\)/)?.[1];
    const display = body.match(/font-display\s*:\s*([a-z-]+)/)?.[1];
    const unicodeRange = body.match(/unicode-range\s*:\s*([^;]+);/)?.[1]?.trim();
    if (family && srcUrl && display) rules.push({ family, srcUrl, display, unicodeRange });
  }
  return rules;
}

function resolveFontFile(srcUrl: string): string {
  if (srcUrl.startsWith("/")) return resolve(uiRoot, "public", srcUrl.slice(1));
  return require.resolve(srcUrl);
}

const fontFaces = parseFontFaces(css);
const byFamily = new Map(fontFaces.map((rule) => [rule.family, rule]));

const PHASE_28_2_FAMILIES = [
  "Geist",
  "Geist Mono",
  "Fira Code",
  "Symbols Nerd Font Mono",
  "Noto Sans Symbols 2",
] as const;

const PINNED_FONT_PACKAGES = [
  "@fontsource-variable/geist",
  "@fontsource-variable/geist-mono",
  "@fontsource-variable/fira-code",
  "@fontsource/noto-sans-symbols-2",
] as const;

describe("paket font lokal offline (Fase 28.2)", () => {
  it("mendeklarasikan seluruh @font-face Fase 28.2 dengan font-display aman dan tanpa URL jaringan", () => {
    for (const family of PHASE_28_2_FAMILIES) {
      const rule = byFamily.get(family);
      expect(rule, `@font-face untuk ${family}`).toBeDefined();
      expect(rule!.display).toBe("swap");
      expect(rule!.srcUrl).not.toMatch(/^(?:https?:)?\/\//i);
    }

    for (const rule of fontFaces) {
      expect(rule.srcUrl, `${rule.family} tidak boleh memakai CDN`).not.toMatch(/^(?:https?:)?\/\//i);
      expect(["swap", "fallback", "optional"]).toContain(rule.display);
    }
  });

  it("setiap @font-face menunjuk ke berkas .woff2 lokal yang ada dan valid", () => {
    for (const rule of fontFaces) {
      const filePath = resolveFontFile(rule.srcUrl);
      expect(existsSync(filePath), `${rule.family} -> ${filePath}`).toBe(true);
      const header = readFileSync(filePath).subarray(0, 4).toString("ascii");
      expect(header, `${rule.family} harus berformat WOFF2`).toBe("wOF2");
    }
  });

  it("hanya membundel subset latin/simbol untuk font Fase 28.2 agar ukuran bundel terkendali", () => {
    expect(byFamily.get("Geist")!.srcUrl).toContain("geist-latin-wght-normal.woff2");
    expect(byFamily.get("Geist Mono")!.srcUrl).toContain("geist-mono-latin-wght-normal.woff2");
    expect(byFamily.get("Fira Code")!.srcUrl).toContain("fira-code-latin-wght-normal.woff2");
    expect(byFamily.get("Noto Sans Symbols 2")!.srcUrl).toContain("noto-sans-symbols-2-symbols-400-normal.woff2");
    expect(byFamily.get("Symbols Nerd Font Mono")!.srcUrl).toBe("/fonts/symbols-nerd-font-mono.woff2");
    expect(byFamily.get("Symbols Nerd Font Mono")!.unicodeRange).toContain("U+E000-F8FF");
  });

  it("mempertahankan Inter dan JetBrains Mono serta menambahkan fallback simbol ke stack font", () => {
    expect(pkg.dependencies["@fontsource-variable/inter"]).toBeTruthy();
    expect(pkg.dependencies["@fontsource-variable/jetbrains-mono"]).toBeTruthy();

    const sansLine = css.match(/--font-sans\s*:\s*([^;]+);/)?.[1] ?? "";
    const monoLine = css.match(/--font-mono\s*:\s*([^;]+);/)?.[1] ?? "";
    expect(sansLine.trim().startsWith('"Geist"')).toBe(true); // bawaan antarmuka (works-design.md §3)
    expect(sansLine).toContain('"Inter Variable"');
    expect(sansLine).toContain('"Noto Sans Symbols 2"');
    expect(monoLine).toContain('"JetBrains Mono Variable"');
    expect(monoLine).toContain('"Symbols Nerd Font Mono"');
    expect(monoLine).toContain('"Noto Sans Symbols 2"');
  });

  it("mem-pin versi eksak paket font baru di package.json dan mencatat seluruh lisensi di THIRD_PARTY_NOTICES.md", () => {
    for (const name of PINNED_FONT_PACKAGES) {
      const version = pkg.dependencies[name];
      expect(version, `${name} harus ada di apps/ui/package.json`).toBeTruthy();
      expect(version, `${name} harus versi eksak tanpa ^ atau ~`).toMatch(/^\d+\.\d+\.\d+$/);
      expect(notices, `${name} harus tercatat di THIRD_PARTY_NOTICES.md`).toContain(name);
    }

    expect(notices).toContain("Symbols Nerd Font Mono");
    expect(notices).toContain("ryanoasis/nerd-fonts");
    expect(existsSync(resolve(uiRoot, "public/fonts/LICENSE-NerdFonts.txt"))).toBe(true);
  });
});
