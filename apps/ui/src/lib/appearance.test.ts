// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  APPEARANCE_EVENT,
  APPEARANCE_FIELDS,
  APPEARANCE_STORAGE_KEY,
  CODE_FONT_ATTR,
  CODE_FONT_VAR,
  DEFAULT_APPEARANCE,
  LEGACY_TEXT_SIZE_KEY,
  applyAppearance,
  codeFontCss,
  motionConfigValue,
  getAppearance,
  normalizeAppearance,
  setAppearance,
  subscribeAppearanceStorage,
} from "./appearance";
import { THEME_STORAGE_KEY } from "./theme";
import { UI_SIZE_STORAGE_KEY } from "./ui-size";

const root = () => document.documentElement;
const attrs = () => Object.values(APPEARANCE_FIELDS).map((f) => f.attr);
const snapshot = () => ({
  ...Object.fromEntries(attrs().map((a) => [a, root().getAttribute(a)])),
  [CODE_FONT_ATTR]: root().getAttribute(CODE_FONT_ATTR),
  [CODE_FONT_VAR]: root().style.getPropertyValue(CODE_FONT_VAR) || null,
});
const clearAttrs = () => {
  attrs().forEach((a) => root().removeAttribute(a));
  root().removeAttribute(CODE_FONT_ATTR);
  root().style.removeProperty(CODE_FONT_VAR);
};

beforeEach(() => {
  window.localStorage.clear();
  clearAttrs();
});

describe("normalizeAppearance", () => {
  it("nilai dan kunci tak dikenal jatuh ke bawaan", () => {
    expect(normalizeAppearance({ textSize: "huge", chatWidth: 3, settingsSize: "huge", bogus: "x" })).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance("lg")).toEqual(DEFAULT_APPEARANCE);
  });
  it("nilai valid dipertahankan, sisanya bawaan", () => {
    expect(normalizeAppearance({ textSize: "xs", motion: "reduced", uiFont: "nope" })).toEqual({ ...DEFAULT_APPEARANCE, textSize: "xs", motion: "reduced" });
  });
});

describe("code font", () => {
  it("nilai valid disimpan, tak valid jatuh ke bawaan", () => {
    expect(normalizeAppearance({ codeFont: "Fira Code, 'Menlo'" }).codeFont).toBe("Fira Code, 'Menlo'");
    expect(normalizeAppearance({ codeFont: "Fira Code!!" }).codeFont).toBe("");
    expect(normalizeAppearance({ codeFont: "a;}body{x:y" }).codeFont).toBe("");
    expect(normalizeAppearance({ codeFont: 5 }).codeFont).toBe("");
  });
  it("codeFontCss mengutip tiap nama", () => {
    expect(codeFontCss("Fira Code, 'Menlo'")).toBe('"Fira Code", "Menlo"');
    expect(codeFontCss("  ")).toBe("");
  });
  it("applyAppearance memasang --font-code-user; kosong menghapusnya", () => {
    setAppearance({ codeFont: "Fira Code", codeFontSize: "16" });
    expect(root().style.getPropertyValue(CODE_FONT_VAR)).toBe('"Fira Code"');
    expect(root().hasAttribute(CODE_FONT_ATTR)).toBe(true);
    expect(root().getAttribute("data-code-size")).toBe("16");
    setAppearance({ codeFont: "", codeFontSize: "13" });
    expect(root().style.getPropertyValue(CODE_FONT_VAR)).toBe("");
    expect(root().hasAttribute(CODE_FONT_ATTR)).toBe(false);
    expect(root().hasAttribute("data-code-size")).toBe(false);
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
    setAppearance({ textSize: "lg", chatWidth: "wide", settingsSize: "large" });
    expect(root().getAttribute("data-text-size")).toBe("lg");
    expect(root().getAttribute("data-chat-width")).toBe("wide");
    expect(root().getAttribute("data-settings-size")).toBe("large");
    setAppearance({ textSize: "md" });
    expect(root().hasAttribute("data-text-size")).toBe(false);
  });

  it("Card size (25b.0): default tanpa atribut, small/large memasang data-card-size", () => {
    expect(DEFAULT_APPEARANCE.cardSize).toBe("default");
    setAppearance({ cardSize: "small" });
    expect(root().getAttribute("data-card-size")).toBe("small");
    setAppearance({ cardSize: "large" });
    expect(root().getAttribute("data-card-size")).toBe("large");
    setAppearance({ cardSize: "default" });
    expect(root().hasAttribute("data-card-size")).toBe(false);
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
    "semua non-bawaan": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "xs", chatWidth: "narrow", settingsSize: "small", uiFont: "serif", responseFont: "sans", motion: "reduced", cardSize: "large" })),
    "code font + ukuran": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ codeFont: "Fira Code, Menlo", codeFontSize: "16" })),
    "code font tak valid": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ codeFont: "x;}", codeFontSize: "99" })),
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

  it("showLineNumbers defaults on and accepts only booleans", () => {
    expect(DEFAULT_APPEARANCE.showLineNumbers).toBe(true);
    expect(normalizeAppearance({ showLineNumbers: false }).showLineNumbers).toBe(false);
    expect(normalizeAppearance({ showLineNumbers: "no" }).showLineNumbers).toBe(true);
  });
});

describe("code theme (light/dark)", () => {
  it("bawaan Claude Light/Dark; id valid dipertahankan", () => {
    expect(DEFAULT_APPEARANCE.codeThemeLight).toBe("claude-light");
    expect(DEFAULT_APPEARANCE.codeThemeDark).toBe("claude-dark");
    const a = normalizeAppearance({ codeThemeLight: "github-light", codeThemeDark: "nord" });
    expect([a.codeThemeLight, a.codeThemeDark]).toEqual(["github-light", "nord"]);
  });
  it("id tak dikenal, bermode salah, atau bukan string jatuh ke bawaan", () => {
    const a = normalizeAppearance({ codeThemeLight: "pierre-light", codeThemeDark: "github-light" });
    expect([a.codeThemeLight, a.codeThemeDark]).toEqual(["claude-light", "claude-dark"]);
    expect(normalizeAppearance({ codeThemeLight: 5 }).codeThemeLight).toBe("claude-light");
  });
  it("setAppearance menyimpan dan getAppearance membaca kembali", () => {
    setAppearance({ codeThemeDark: "dracula" });
    expect(getAppearance().codeThemeDark).toBe("dracula");
    expect(getAppearance().codeThemeLight).toBe("claude-light");
  });
});

describe("subscribeAppearanceStorage", () => {
  const fireStorage = (key: string | null, storageArea: Storage = window.localStorage) => {
    window.dispatchEvent(new StorageEvent("storage", { key, storageArea }));
  };

  beforeEach(() => {
    root().removeAttribute("data-theme");
    root().style.colorScheme = "";
    root().removeAttribute("data-ui-size");
  });

  it("menerapkan ulang tema, ukuran, dan font saat storage berubah lalu berhenti setelah dilepas", () => {
    const onAppearance = vi.fn();
    window.addEventListener(APPEARANCE_EVENT, onAppearance);
    const stop = subscribeAppearanceStorage();

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
      fireStorage(THEME_STORAGE_KEY);
      expect(root().getAttribute("data-theme")).toBe("dark");
      expect(root().style.colorScheme).toBe("dark");

      window.localStorage.setItem(UI_SIZE_STORAGE_KEY, "large");
      fireStorage(UI_SIZE_STORAGE_KEY);
      expect(root().getAttribute("data-ui-size")).toBe("large");

      window.localStorage.setItem(
        APPEARANCE_STORAGE_KEY,
        JSON.stringify({ textSize: "lg", uiFont: "serif", responseFont: "sans", codeFont: "Fira Code" }),
      );
      fireStorage(APPEARANCE_STORAGE_KEY);
      expect(root().getAttribute("data-text-size")).toBe("lg");
      expect(root().getAttribute("data-ui-font")).toBe("serif");
      expect(root().getAttribute("data-response-font")).toBe("sans");
      expect(root().style.getPropertyValue(CODE_FONT_VAR)).toBe('"Fira Code"');
      expect(onAppearance).toHaveBeenCalledTimes(1);

      // Kunci lain dan sessionStorage diabaikan
      window.localStorage.setItem(THEME_STORAGE_KEY, "light");
      fireStorage("works.other");
      fireStorage(THEME_STORAGE_KEY, window.sessionStorage);
      expect(root().getAttribute("data-theme")).toBe("dark");

      // clear() dari jendela lain (key === null) mereset semua
      window.localStorage.clear();
      fireStorage(null);
      expect(root().getAttribute("data-theme")).toBe("light");
      expect(root().hasAttribute("data-ui-size")).toBe(false);
      expect(root().hasAttribute("data-text-size")).toBe(false);
      expect(root().hasAttribute(CODE_FONT_ATTR)).toBe(false);
      expect(onAppearance).toHaveBeenCalledTimes(2);

      // Setelah dilepas (termasuk panggil ulang), listener tidak lagi aktif
      stop();
      stop();
      window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
      fireStorage(THEME_STORAGE_KEY);
      expect(root().getAttribute("data-theme")).toBe("light");
    } finally {
      stop();
      window.removeEventListener(APPEARANCE_EVENT, onAppearance);
    }
  });

  it("dua pelanggan hanya memasang satu listener aktif sampai keduanya dilepas", () => {
    const onAppearance = vi.fn();
    window.addEventListener(APPEARANCE_EVENT, onAppearance);
    const stopA = subscribeAppearanceStorage();
    const stopB = subscribeAppearanceStorage();

    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "sm" }));
      fireStorage(APPEARANCE_STORAGE_KEY);
      expect(onAppearance).toHaveBeenCalledTimes(1);

      stopA();
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "lg" }));
      fireStorage(APPEARANCE_STORAGE_KEY);
      expect(root().getAttribute("data-text-size")).toBe("lg");
      expect(onAppearance).toHaveBeenCalledTimes(2);

      stopB();
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "xs" }));
      fireStorage(APPEARANCE_STORAGE_KEY);
      expect(root().getAttribute("data-text-size")).toBe("lg");
      expect(onAppearance).toHaveBeenCalledTimes(2);
    } finally {
      stopA();
      stopB();
      window.removeEventListener(APPEARANCE_EVENT, onAppearance);
    }
  });
});
