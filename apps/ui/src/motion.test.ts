import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 14.5-e (works-design.md §5 Motion): dua token (150 ms state kontrol, 250 ms panel), satu kurva, tanpa overshoot.
 * Pemindai sumber: tanpa `transition-all`, durasi/kurva hanya lewat token, tanpa efek tombol terangkat.
 */
const SRC = import.meta.dirname;

function sourceFiles(dir = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const stripComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const files = sourceFiles().map((file) => ({ name: relative(SRC, file).replace(/\\/g, "/"), text: stripComments(readFileSync(file, "utf8")) }));

function offenders(pattern: RegExp, allow: (file: string) => boolean = () => false) {
  return files.filter((file) => !allow(file.name)).flatMap((file) => [...file.text.matchAll(pattern)].map((match) => `${file.name}: ${match[0].slice(0, 60)}`));
}

describe("14.5-e: motion", () => {
  it("tidak ada transition-all atau transition: all", () => {
    expect(offenders(/transition-all|transition:\s*all\b/g)).toEqual([]);
  });

  it("durasi Tailwind hanya lewat token (duration-(--duration-fast|base)), bukan angka", () => {
    expect(offenders(/\bduration-(?:\d+|\[)/g)).toEqual([]);
  });

  it("kurva hanya lewat token: tanpa ease-out/in, [transition-timing-function] atau cubic-bezier selain definisi token", () => {
    expect(offenders(/\bease-(?:in|out|in-out|linear)\b|transition-timing-function|cubic-bezier\(/g, (name) => name === "styles.css")).toEqual([]);
    const css = files.find((file) => file.name === "styles.css")!.text;
    expect([...css.matchAll(/cubic-bezier\([^)]*\)/g)].map((match) => match[0])).toEqual(["cubic-bezier(0.2, 0, 0, 1)"]);
  });

  it("deklarasi CSS transition memakai var(--duration-*) dan var(--ease-standard), tanpa waktu atau kurva mentah", () => {
    const bad: string[] = [];
    for (const file of files) {
      for (const match of file.text.matchAll(/(?<![-\w])transition:\s*([^;}]*)[;}]/g)) {
        const value = match[1]!;
        if (/^none\b/.test(value.trim())) continue;
        if (/\b\d*\.?\d+m?s\b|\bease(?:-in|-out|-in-out)?\b|cubic-bezier|linear\b/.test(value.replace(/var\([^)]*\)/g, ""))) bad.push(`${file.name}: ${value.replace(/\s+/g, " ").trim().slice(0, 70)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("tidak ada efek terangkat/membesar saat hover; tekan = scale .98 global di CSS (4.1/A1, pop up 10e-3 dihapus)", () => {
    expect(offenders(/(?:group-)?hover:-?translate-y|(?:group-)?hover:scale|active:scale|active:translate/g)).toEqual([]);
    const css = files.find((file) => file.name === "styles.css")!.text;
    const lifted = [...css.matchAll(/([^{}]*:hover[^{}]*)\{([^}]*)\}/g)].filter((match) => /transform:\s*translateY\(-\d+px\)/.test(match[2]!)).map((match) => match[1]!.trim());
    expect(lifted).toEqual([]);
    expect(css).toMatch(/button:not\(:disabled\):active\s*\{\s*transform:\s*scale\(0\.98\)/);
  });

  it("token motion didefinisikan: 150 ms, 250 ms, satu kurva", () => {
    const css = files.find((file) => file.name === "styles.css")!.text;
    expect(css).toMatch(/--duration-fast:\s*150ms/);
    expect(css).toMatch(/--duration-base:\s*250ms/);
    expect(css).toMatch(/--ease-standard:\s*cubic-bezier\(0\.2, 0, 0, 1\)/);
  });
  it("L7.2: deklarasi `animation:` memakai durasi token dan kurva token (steps/ease-in-out hanya untuk loop)", () => {
    const bad: string[] = [];
    for (const file of files) {
      for (const match of file.text.matchAll(/(?<![-\w])animation:\s*([^;}]*)[;}]/g)) {
        const value = match[1]!.replace(/\s+/g, " ").trim();
        if (/^none\b/.test(value)) continue;
        const loop = /\binfinite\b/.test(value); // loop sekitar boleh ease-in-out (mockup pulse/lampu)
        const raw = value.replace(/var\([^)]*\)/g, "").replace(loop ? /ease-in-out/ : /$^/, "");
        if (/\b\d*\.?\d+m?s\b/.test(raw)) bad.push(`${file.name}: durasi mentah: ${value.slice(0, 70)}`);
        if (/\bease(?:-in|-out)?\b|\blinear\b|cubic-bezier/.test(raw)) bad.push(`${file.name}: kurva mentah: ${value.slice(0, 70)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("L7.2: transisi/animasi bawaan Tailwind memakai token; reduced motion menghentikan loop", () => {
    const css = files.find((file) => file.name === "styles.css")!.text;
    expect(css).toMatch(/--default-transition-duration:\s*var\(--duration-fast\)/);
    expect(css).toMatch(/--default-transition-timing-function:\s*var\(--ease-standard\)/);
    expect(css).toMatch(/--animate-pulse:\s*pulse var\(--duration-pulse\)/);
    expect(css.match(/animation-iteration-count:\s*1\s*!important/g)).toHaveLength(2); // data-motion="reduced" + media query
  });
});
