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
  DEFAULT_TEXT_SIZE,
  LEGACY_TEXT_SIZE_KEY,
  TEXT_SIZE_ATTR,
  TEXT_SIZE_MAX,
  TEXT_SIZE_MIN,
  TEXT_SIZE_VAR,
  UI_FONT_DISPLAY_VAR,
  UI_FONT_SANS_VAR,
  UI_FONT_USER_ATTR,
  applyAppearance,
  clampTextSize,
  codeFontCss,
  TEXT_SIZE_WHEEL_INTERVAL_MS,
  motionConfigValue,
  getAppearance,
  normalizeAppearance,
  parseTextSize,
  resolveAvailableFont,
  setAppearance,
  stepTextSize,
  subscribeAppearanceStorage,
  textSizePresetFor,
} from "./appearance";
import { THEME_STORAGE_KEY } from "./theme";
import { UI_SIZE_STORAGE_KEY } from "./ui-size";

const SETTINGS_VARS = ["--settings-w", "--settings-h", "--settings-top", "--settings-shift", "--settings-room"] as const;
const root = () => document.documentElement;
const attrs = () => Object.values(APPEARANCE_FIELDS).map((f) => f.attr);
const snapshot = () => ({
  ...Object.fromEntries(attrs().map((a) => [a, root().getAttribute(a)])),
  [TEXT_SIZE_ATTR]: root().getAttribute(TEXT_SIZE_ATTR),
  [TEXT_SIZE_VAR]: root().style.getPropertyValue(TEXT_SIZE_VAR) || null,
  ...Object.fromEntries(SETTINGS_VARS.map((v) => [v, root().style.getPropertyValue(v) || null])),
  [CODE_FONT_ATTR]: root().getAttribute(CODE_FONT_ATTR),
  [CODE_FONT_VAR]: root().style.getPropertyValue(CODE_FONT_VAR) || null,
  [UI_FONT_USER_ATTR]: root().getAttribute(UI_FONT_USER_ATTR),
  [UI_FONT_SANS_VAR]: root().style.getPropertyValue(UI_FONT_SANS_VAR) || null,
  [UI_FONT_DISPLAY_VAR]: root().style.getPropertyValue(UI_FONT_DISPLAY_VAR) || null,
});
const clearAttrs = () => {
  attrs().forEach((a) => root().removeAttribute(a));
  root().removeAttribute(TEXT_SIZE_ATTR);
  root().style.removeProperty(TEXT_SIZE_VAR);
  SETTINGS_VARS.forEach((v) => root().style.removeProperty(v));
  root().removeAttribute(CODE_FONT_ATTR);
  root().style.removeProperty(CODE_FONT_VAR);
  root().removeAttribute(UI_FONT_USER_ATTR);
  root().style.removeProperty(UI_FONT_SANS_VAR);
  root().style.removeProperty(UI_FONT_DISPLAY_VAR);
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
    expect(normalizeAppearance({ textSize: "xs", motion: "reduced", uiFont: "nope" })).toEqual({ ...DEFAULT_APPEARANCE, textSize: 12, motion: "reduced" });
    expect(normalizeAppearance({ textSize: 15, settingsSize: "fullscreen" })).toEqual({ ...DEFAULT_APPEARANCE, textSize: 15, settingsSize: "fullscreen" });
  });
});

describe("parseTextSize & clampTextSize (28.4)", () => {
  it("kunci prototipe bukan ukuran legacy (R3)", () => {
    for (const k of ["constructor", "__proto__", "toString"]) expect(parseTextSize(k)).toBe(DEFAULT_TEXT_SIZE);
  });

  it("parsing angka px, string angka/px, dan preset lama; batas min/maks terjepit", () => {
    expect(parseTextSize(15)).toBe(15);
    expect(parseTextSize(15.6)).toBe(16);
    expect(parseTextSize("17")).toBe(17);
    expect(parseTextSize(" 19px ")).toBe(19);
    expect(parseTextSize("xs")).toBe(12);
    expect(parseTextSize("sm")).toBe(14);
    expect(parseTextSize("md")).toBe(16);
    expect(parseTextSize("lg")).toBe(18);
    expect(parseTextSize("small")).toBe(14);
    expect(parseTextSize("default")).toBe(16);
    expect(parseTextSize("large")).toBe(18);
    expect(parseTextSize(4)).toBe(TEXT_SIZE_MIN);
    expect(parseTextSize(99)).toBe(TEXT_SIZE_MAX);
    expect(parseTextSize("5px")).toBe(TEXT_SIZE_MIN);
    expect(parseTextSize("120")).toBe(TEXT_SIZE_MAX);
    expect(clampTextSize(0)).toBe(TEXT_SIZE_MIN);
    expect(clampTextSize(100)).toBe(TEXT_SIZE_MAX);
  });

  it("masukan tak valid jatuh ke bawaan 16 px", () => {
    for (const bad of [null, undefined, "", "huge", "-5", 0, -10, Number.NaN, Number.POSITIVE_INFINITY, {}]) {
      expect(parseTextSize(bad)).toBe(DEFAULT_TEXT_SIZE);
    }
  });

  it("textSizePresetFor mengenali 12/14/16/18 dan null untuk Custom", () => {
    expect(textSizePresetFor(12)).toBe("xs");
    expect(textSizePresetFor(14)).toBe("sm");
    expect(textSizePresetFor(16)).toBe("md");
    expect(textSizePresetFor(18)).toBe("lg");
    expect(textSizePresetFor(15)).toBeNull();
    expect(textSizePresetFor(22)).toBeNull();
  });
});

describe("code font", () => {
  it("nilai valid disimpan, tak valid jatuh ke bawaan", () => {
    expect(normalizeAppearance({ codeFont: "Fira Code, 'Menlo'" }).codeFont).toBe("Fira Code, 'Menlo'");
    expect(normalizeAppearance({ codeFont: "Fira Code!!" }).codeFont).toBe("");
    expect(normalizeAppearance({ codeFont: "a;}body{x:y" }).codeFont).toBe("");
    expect(normalizeAppearance({ codeFont: 5 }).codeFont).toBe("");
  });
  it("codeFontCss membuang kutip di dalam nama (R4)", () => {
    expect(codeFontCss('a"b, \'c\'d')).toBe('"ab", "cd"');
    expect(codeFontCss('""')).toBe("");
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

describe("ui font OS & fallback (Fase 28.3)", () => {
  it("uiFontFamily valid disimpan & diterapkan ke --font-sans/--font-display; tak valid jatuh ke kosong", () => {
    expect(normalizeAppearance({ uiFontFamily: "Segoe UI" }).uiFontFamily).toBe("Segoe UI");
    expect(normalizeAppearance({ uiFontFamily: "bad;}body{color:red" }).uiFontFamily).toBe("");
    expect(normalizeAppearance({ uiFontFamily: 123 }).uiFontFamily).toBe("");

    setAppearance({ uiFontFamily: "Segoe UI" });
    expect(root().hasAttribute(UI_FONT_USER_ATTR)).toBe(true);
    expect(root().style.getPropertyValue(UI_FONT_SANS_VAR)).toContain('"Segoe UI"');
    expect(root().style.getPropertyValue(UI_FONT_DISPLAY_VAR)).toBe("var(--font-sans)");

    setAppearance({ uiFontFamily: "" });
    expect(root().hasAttribute(UI_FONT_USER_ATTR)).toBe(false);
    expect(root().style.getPropertyValue(UI_FONT_SANS_VAR)).toBe("");
    expect(root().style.getPropertyValue(UI_FONT_DISPLAY_VAR)).toBe("");
  });

  it("resolveAvailableFont jatuh kembali ke bawaan bila font tidak ada lagi di OS", () => {
    expect(resolveAvailableFont("", ["Arial"])).toBe("");
    expect(resolveAvailableFont("Missing Font", [])).toBe("Missing Font"); // daftar OS belum tersedia -> pertahankan
    expect(resolveAvailableFont("Segoe UI", ["Arial", "segoe ui"])).toBe("Segoe UI");
    expect(resolveAvailableFont("Geist", ["Arial"], ["Geist"])).toBe("Geist");
    expect(resolveAvailableFont("Removed Font", ["Arial", "Segoe UI"], ["Inter"])).toBe("");
  });
});

describe("getAppearance", () => {
  it("JSON rusak → bawaan", () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, "{not json");
    expect(getAppearance()).toEqual(DEFAULT_APPEARANCE);
  });
});

describe("migrasi works.textSize", () => {
  for (const [old, next] of [["small", 14], ["default", 16], ["large", 18], ["huge", 16]] as const) {
    it(`${old} → ${next}`, () => {
      window.localStorage.setItem(LEGACY_TEXT_SIZE_KEY, old);
      expect(getAppearance().textSize).toBe(next);
    });
  }
  it("works.appearance dengan preset lama xs/sm/md/lg bermigrasi aman ke px", () => {
    for (const [old, next] of [["xs", 12], ["sm", 14], ["md", 16], ["lg", 18]] as const) {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: old }));
      expect(getAppearance().textSize).toBe(next);
    }
  });
  it("works.appearance menang atas kunci lama; setAppearance menghapus kunci lama", () => {
    window.localStorage.setItem(LEGACY_TEXT_SIZE_KEY, "large");
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "xs" }));
    expect(getAppearance().textSize).toBe(12);
    setAppearance({ motion: "full" });
    expect(window.localStorage.getItem(LEGACY_TEXT_SIZE_KEY)).toBeNull();
  });
});

describe("applyAppearance / setAppearance", () => {
  it("bawaan = tanpa atribut; selain bawaan = atribut & CSS var", () => {
    applyAppearance(DEFAULT_APPEARANCE);
    expect(Object.values(snapshot()).every((v) => v === null)).toBe(true);
    setAppearance({ textSize: 18, chatWidth: "wide", settingsSize: "large" });
    expect(root().getAttribute("data-text-size")).toBe("18");
    expect(root().style.getPropertyValue(TEXT_SIZE_VAR)).toBe("18px");
    expect(root().getAttribute("data-chat-width")).toBe("wide");
    expect(root().getAttribute("data-settings-size")).toBe("large");
    setAppearance({ textSize: 15, settingsSize: "fullscreen" });
    expect(root().getAttribute("data-text-size")).toBe("15");
    expect(root().style.getPropertyValue(TEXT_SIZE_VAR)).toBe("15px");
    expect(root().getAttribute("data-settings-size")).toBe("fullscreen");
    expect(root().style.getPropertyValue("--settings-w")).toBe("100vw");
    expect(root().style.getPropertyValue("--settings-h")).toBe("100vh");
    setAppearance({ textSize: 16, settingsSize: "medium" });
    expect(root().hasAttribute("data-text-size")).toBe(false);
    expect(root().style.getPropertyValue(TEXT_SIZE_VAR)).toBe("");
    expect(root().hasAttribute("data-settings-size")).toBe(false);
    expect(root().style.getPropertyValue("--settings-w")).toBe("");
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
    "textSize custom 15 px + fullscreen": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: 15, settingsSize: "fullscreen" })),
    "textSize di luar batas terjepit": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: 99 })),
    "textSize string px": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "21px" })),
    "textSize bawaan 16": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: 16 })),
    "code font + ukuran": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ codeFont: "Fira Code, Menlo", codeFontSize: "16" })),
    "code font kutip di tengah nama": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ codeFont: 'a"b, \'c\'d' })),
    "code font tak valid": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ codeFont: "x;}", codeFontSize: "99" })),
    "ui font OS": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ uiFontFamily: "Segoe UI" })),
    "ui font tak valid": () => window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ uiFontFamily: "bad;}" })),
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
        JSON.stringify({ textSize: 19, settingsSize: "fullscreen", uiFont: "serif", responseFont: "sans", codeFont: "Fira Code" }),
      );
      fireStorage(APPEARANCE_STORAGE_KEY);
      expect(root().getAttribute("data-text-size")).toBe("19");
      expect(root().style.getPropertyValue(TEXT_SIZE_VAR)).toBe("19px");
      expect(root().getAttribute("data-settings-size")).toBe("fullscreen");
      expect(root().style.getPropertyValue("--settings-w")).toBe("100vw");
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
      expect(root().style.getPropertyValue(TEXT_SIZE_VAR)).toBe("");
      expect(root().hasAttribute("data-settings-size")).toBe(false);
      expect(root().style.getPropertyValue("--settings-w")).toBe("");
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
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: 18 }));
      fireStorage(APPEARANCE_STORAGE_KEY);
      expect(root().getAttribute("data-text-size")).toBe("18");
      expect(onAppearance).toHaveBeenCalledTimes(2);

      stopB();
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: 12 }));
      fireStorage(APPEARANCE_STORAGE_KEY);
      expect(root().getAttribute("data-text-size")).toBe("18");
      expect(onAppearance).toHaveBeenCalledTimes(2);
    } finally {
      stopA();
      stopB();
      window.removeEventListener(APPEARANCE_EVENT, onAppearance);
    }
  });

  it("Ctrl+Scroll dibatasi satu langkah per TEXT_SIZE_WHEEL_INTERVAL_MS tetapi tetap mencegah zoom bawaan (R6)", () => {
    const stop = subscribeAppearanceStorage();
    let t = 1_000_000;
    const spy = vi.spyOn(performance, "now").mockImplementation(() => t);
    try {
      const fire = () => {
        const e = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, cancelable: true });
        window.dispatchEvent(e);
        return e;
      };
      fire();
      const burst = fire();
      expect(burst.defaultPrevented).toBe(true);
      expect(getAppearance().textSize).toBe(17);
      t += TEXT_SIZE_WHEEL_INTERVAL_MS;
      fire();
      expect(getAppearance().textSize).toBe(18);
    } finally {
      spy.mockRestore();
      stop();
    }
  });

  it("Ctrl+Scroll mengubah ukuran teks per 1 px sampai batas min/maks tanpa mengganggu scroll biasa", () => {
    let t = 10_000_000;
    const spy = vi.spyOn(performance, "now").mockImplementation(() => (t += 1000));
    const stop = subscribeAppearanceStorage();
    try {
      // Scroll biasa tanpa Ctrl tidak dicegah dan tidak mengubah ukuran
      const plain = new WheelEvent("wheel", { deltaY: -100, ctrlKey: false, cancelable: true });
      window.dispatchEvent(plain);
      expect(plain.defaultPrevented).toBe(false);
      expect(getAppearance().textSize).toBe(16);

      // Ctrl+Scroll atas (+1 px)
      const up = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, cancelable: true });
      window.dispatchEvent(up);
      expect(up.defaultPrevented).toBe(true);
      expect(getAppearance().textSize).toBe(17);
      expect(root().style.getPropertyValue(TEXT_SIZE_VAR)).toBe("17px");

      // Ctrl+Scroll bawah (-1 px) kembali ke bawaan 16
      const down = new WheelEvent("wheel", { deltaY: 100, ctrlKey: true, cancelable: true });
      window.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
      expect(getAppearance().textSize).toBe(16);
      expect(root().style.getPropertyValue(TEXT_SIZE_VAR)).toBe("");

      // Mentok di TEXT_SIZE_MIN dan TEXT_SIZE_MAX
      setAppearance({ textSize: TEXT_SIZE_MIN });
      window.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, ctrlKey: true, cancelable: true }));
      expect(getAppearance().textSize).toBe(TEXT_SIZE_MIN);

      setAppearance({ textSize: TEXT_SIZE_MAX });
      window.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, cancelable: true }));
      expect(getAppearance().textSize).toBe(TEXT_SIZE_MAX);

      // stepTextSize juga menjepit batas
      expect(stepTextSize(5)).toBe(TEXT_SIZE_MAX);
      expect(stepTextSize(-50)).toBe(TEXT_SIZE_MIN);

      // Setelah dilepas, Ctrl+Scroll tidak lagi mengubah ukuran
      spy.mockRestore();
      stop();
      const after = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, cancelable: true });
      window.dispatchEvent(after);
      expect(after.defaultPrevented).toBe(false);
      expect(getAppearance().textSize).toBe(TEXT_SIZE_MIN);
    } finally {
      stop();
    }
  });

  it("event storage menyinkronkan uiFontFamily dan codeFont lintas jendela (27.3 + 28.3)", () => {
    const stop = subscribeAppearanceStorage();
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ uiFontFamily: "Segoe UI", codeFont: "Cascadia Code" }));
      fireStorage(APPEARANCE_STORAGE_KEY);
      expect(root().hasAttribute(UI_FONT_USER_ATTR)).toBe(true);
      expect(root().style.getPropertyValue(UI_FONT_SANS_VAR)).toContain('"Segoe UI"');
      expect(root().hasAttribute(CODE_FONT_ATTR)).toBe(true);
      expect(root().style.getPropertyValue(CODE_FONT_VAR)).toBe('"Cascadia Code"');

      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ uiFontFamily: "", codeFont: "" }));
      fireStorage(APPEARANCE_STORAGE_KEY);
      expect(root().hasAttribute(UI_FONT_USER_ATTR)).toBe(false);
      expect(root().style.getPropertyValue(UI_FONT_SANS_VAR)).toBe("");
      expect(root().hasAttribute(CODE_FONT_ATTR)).toBe(false);
      expect(root().style.getPropertyValue(CODE_FONT_VAR)).toBe("");
    } finally {
      stop();
    }
  });
});
