// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import {
  APPEARANCE_FIELDS,
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  LEGACY_TEXT_SIZE_KEY,
  applyAppearance,
  motionConfigValue,
  getAppearance,
  normalizeAppearance,
  setAppearance,
} from "./appearance";

const root = () => document.documentElement;
const attrs = () => Object.values(APPEARANCE_FIELDS).map((f) => f.attr);
const snapshot = () => Object.fromEntries(attrs().map((a) => [a, root().getAttribute(a)]));
const clearAttrs = () => attrs().forEach((a) => root().removeAttribute(a));

beforeEach(() => {
  window.localStorage.clear();
  clearAttrs();
});

describe("normalizeAppearance", () => {
  it("nilai dan kunci tak dikenal jatuh ke bawaan", () => {
    expect(normalizeAppearance({ textSize: "huge", chatWidth: 3, bogus: "x" })).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance("lg")).toEqual(DEFAULT_APPEARANCE);
  });
  it("nilai valid dipertahankan, sisanya bawaan", () => {
    expect(normalizeAppearance({ textSize: "xs", motion: "reduced", uiFont: "nope" })).toEqual({ ...DEFAULT_APPEARANCE, textSize: "xs", motion: "reduced" });
  });
});

describe("getAppearance", () => {
  it("JSON rusak → bawaan", () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, "{not json");
    expect(getAppearance()).toEqual(DEFAULT_APPEARANCE);
  });
});

describe("migrasi works.textSize", () => {
  for (const [old, next] of [["small", "sm"], ["default", "md"], ["large", "lg"], ["huge", "md"]] as const) {
    it(`${old} → ${next}`, () => {
      window.localStorage.setItem(LEGACY_TEXT_SIZE_KEY, old);
      expect(getAppearance().textSize).toBe(next);
    });
  }
  it("works.appearance menang atas kunci lama; setAppearance menghapus kunci lama", () => {
    window.localStorage.setItem(LEGACY_TEXT_SIZE_KEY, "large");
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "xs" }));
    expect(getAppearance().textSize).toBe("xs");
    setAppearance({ motion: "full" });
    expect(window.localStorage.getItem(LEGACY_TEXT_SIZE_KEY)).toBeNull();
  });
});

describe("applyAppearance / setAppearance", () => {
  it("bawaan = tanpa atribut; selain bawaan = atribut", () => {
    applyAppearance(DEFAULT_APPEARANCE);
    expect(Object.values(snapshot()).every((v) => v === null)).toBe(true);
    setAppearance({ textSize: "lg", chatWidth: "wide" });
    expect(root().getAttribute("data-text-size")).toBe("lg");
    expect(root().getAttribute("data-chat-width")).toBe("wide");
    setAppearance({ textSize: "md" });
    expect(root().hasAttribute("data-text-size")).toBe(false);
  });
});

describe("theme-init.js ↔ applyAppearance", () => {
  const script = readFileSync(new NodeURL("../../public/theme-init.js", import.meta.url), "utf8");
  const run = () => new Function(script)();

  it("daftar nilai di skrip sama dengan APPEARANCE_FIELDS", () => {
    for (const [key, f] of Object.entries(APPEARANCE_FIELDS)) {
      expect(script, key).toContain(`${key}: ["${f.attr}", [${f.values.map((v) => `"${v}"`).join(", ")}]]`);
    }
  });

  const cases: Record<string, () => void> = {
    kosong: () => undefined,
    "semua non-bawaan": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "xs", chatWidth: "narrow", uiFont: "serif", responseFont: "sans", motion: "reduced" })),
    "nilai tak dikenal": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "huge", motion: 1, uiFont: "system" })),
    "JSON rusak": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, "{oops"),
    "bukan objek": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, "null"),
    "kunci lama small": () => window.localStorage.setItem(LEGACY_TEXT_SIZE_KEY, "small"),
    "kunci lama large": () => window.localStorage.setItem(LEGACY_TEXT_SIZE_KEY, "large"),
    "kunci lama default": () => window.localStorage.setItem(LEGACY_TEXT_SIZE_KEY, "default"),
    "kunci lama tak dikenal": () => window.localStorage.setItem(LEGACY_TEXT_SIZE_KEY, "huge"),
  };
  for (const [name, seed] of Object.entries(cases)) {
    it(`${name}: skrip sama dengan applyAppearance`, () => {
      seed();
      run();
      const fromScript = snapshot();
      clearAttrs();
      applyAppearance(getAppearance());
      expect(fromScript).toEqual(snapshot());
    });
  }
});

describe("motionConfigValue / prefersReducedMotion", () => {
  it("maps Motion to framer-motion reducedMotion", () => {
    expect(motionConfigValue("system")).toBe("user");
    expect(motionConfigValue("reduced")).toBe("always");
    expect(motionConfigValue("full")).toBe("never");
  });
});
