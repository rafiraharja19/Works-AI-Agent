import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DURATION_BASE, DURATION_FAST, EASE_STANDARD, SPRING_NO_BOUNCE, STAGGER, TITLE_FADE_DURATION } from "./motion";

const SRC = join(__dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) && n !== "motion.ts" ? [p] : [];
  });
}

describe("motion constants", () => {
  it("cocok dengan var CSS", () => {
    const css = readFileSync(join(SRC, "styles.css"), "utf8");
    expect(css).toContain(`--duration-fast: ${DURATION_FAST}ms`);
    expect(css).toContain(`--duration-base: ${DURATION_BASE}ms`);
    expect(css).toContain("--ease-standard: cubic-bezier(0.2, 0, 0, 1)");
    expect(EASE_STANDARD).toEqual([0.2, 0, 0, 1]);
    expect(STAGGER).toBe(30);
    expect(css).toContain(`--title-fade-duration: ${TITLE_FADE_DURATION}ms`);
  });

  it("title-fade: animasi dimatikan saat reduced motion (data-motion dan media query)", () => {
    const css = readFileSync(join(SRC, "styles.css"), "utf8");
    expect(css).toContain(':root[data-motion="reduced"] .title-fade');
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*:root:not\(\[data-motion="full"\]\) \.title-fade \{\s*animation: none;/);
  });

  it("spring tanpa overshoot", () => {
    expect(SPRING_NO_BOUNCE.bounce).toBe(0);
  });

  it("tidak ada durasi/easing framer berupa angka di luar motion.ts", () => {
    const bad = sources(SRC).flatMap((f) => {
      const s = readFileSync(f, "utf8");
      if (!s.includes("framer-motion")) return [];
      return s
        .split("\n")
        .map((l, i) => ({ l, n: i + 1 }))
        .filter(({ l }) => /\b(duration|delay|ease|stiffness|damping|bounce|mass)\s*:\s*(\[|-?\d)/.test(l) && !/\bduration\s*:\s*0\b/.test(l))
        .map(({ n }) => `${f}:${n}`);
    });
    expect(bad).toEqual([]);
  });
});
