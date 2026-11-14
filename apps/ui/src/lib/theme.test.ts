// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { THEME_STORAGE_KEY, applyTheme, getThemeChoice, initTheme, resolveTheme, setThemeChoice, type ThemeChoice } from "./theme";

type Listener = (event: { matches: boolean }) => void;

/** matchMedia palsu: OS bisa diganti lewat setOsDark() dan memicu pendengar seperti browser sungguhan. */
function installMatchMedia(initialDark: boolean) {
  let dark = initialDark;
  const listeners = new Set<Listener>();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      get matches() {
        return query.includes("dark") ? dark : false;
      },
      media: query,
      addEventListener: (_: string, fn: Listener) => void listeners.add(fn),
      removeEventListener: (_: string, fn: Listener) => void listeners.delete(fn),
    }),
  });
  return {
    setOsDark(next: boolean) {
      dark = next;
      for (const fn of [...listeners]) fn({ matches: next });
    },
    listenerCount: () => listeners.size,
  };
}

const root = () => document.documentElement;

beforeEach(() => {
  window.localStorage.clear();
  root().removeAttribute("data-theme");
  root().style.colorScheme = "";
});

afterEach(() => {
  window.localStorage.clear();
});

describe("resolveTheme", () => {
  it("pilihan eksplisit mengabaikan OS", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("tasku-light", true)).toBe("tasku-light");
  });
  it("System mengikuti OS", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});

describe("getThemeChoice", () => {
  it("bawaan System", () => {
    expect(getThemeChoice()).toBe("system");
  });
  it("nilai tersimpan yang tidak dikenal kembali ke System", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "sepia");
    expect(getThemeChoice()).toBe("system");
  });
  it("membaca pilihan tersimpan", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    expect(getThemeChoice()).toBe("light");
  });
});

describe("setThemeChoice / applyTheme", () => {
  it("menyimpan pilihan dan memasang data-theme serta color-scheme", () => {
    installMatchMedia(true);
    setThemeChoice("light");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(root().dataset.theme).toBe("light");
    expect(root().style.colorScheme).toBe("light");
  });
  it("System memakai preferensi OS saat ini", () => {
    installMatchMedia(true);
    applyTheme("system");
    expect(root().dataset.theme).toBe("dark");
  });
});

describe("Tasku light", () => {
  it("dipasang sebagai data-theme dengan color-scheme light; System tidak pernah memilihnya", () => {
    installMatchMedia(true);
    setThemeChoice("tasku-light");
    expect(getThemeChoice()).toBe("tasku-light");
    expect(root().dataset.theme).toBe("tasku-light");
    expect(root().style.colorScheme).toBe("light");
    expect(resolveTheme("system", true)).not.toBe("tasku-light");
    expect(resolveTheme("system", false)).not.toBe("tasku-light");
  });
});

describe("initTheme", () => {
  it("ganti tema OS saat pilihan System: UI ikut tanpa reload", () => {
    const os = installMatchMedia(false);
    const stop = initTheme();
    expect(root().dataset.theme).toBe("light");
    os.setOsDark(true);
    expect(root().dataset.theme).toBe("dark");
    os.setOsDark(false);
    expect(root().dataset.theme).toBe("light");
    stop();
    expect(os.listenerCount()).toBe(0);
  });
  it("pilihan eksplisit tidak berubah saat OS berganti", () => {
    const os = installMatchMedia(false);
    setThemeChoice("dark");
    const stop = initTheme();
    os.setOsDark(false);
    os.setOsDark(true);
    expect(root().dataset.theme).toBe("dark");
    stop();
  });
  it("setThemeChoice setelah init langsung memengaruhi tampilan", () => {
    const os = installMatchMedia(true);
    const stop = initTheme();
    setThemeChoice("light");
    os.setOsDark(true);
    expect(root().dataset.theme).toBe("light");
    stop();
  });
});

describe("sinkron ke aplikasi desktop", () => {
  const calls: string[] = [];
  beforeEach(() => {
    calls.length = 0;
    (window as unknown as { works?: unknown }).works = { desktop: { setTheme: (choice: string) => (calls.push(choice), Promise.resolve(choice)) } };
  });
  afterEach(() => {
    delete (window as unknown as { works?: unknown }).works;
  });
  it("setThemeChoice meneruskan pilihan ke proses utama", () => {
    installMatchMedia(false);
    setThemeChoice("dark");
    expect(calls).toEqual(["dark"]);
  });
  it("initTheme mengirim pilihan tersimpan sekali saat start", () => {
    installMatchMedia(false);
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    initTheme()();
    expect(calls).toEqual(["light"]);
  });
  it("tanpa jembatan desktop (browser biasa) tidak error", () => {
    delete (window as unknown as { works?: unknown }).works;
    installMatchMedia(false);
    expect(() => setThemeChoice("dark")).not.toThrow();
  });
  it("jembatan yang menolak (rejected) tidak menjatuhkan UI", async () => {
    (window as unknown as { works?: unknown }).works = { desktop: { setTheme: () => Promise.reject(new Error("ipc")) } };
    installMatchMedia(false);
    expect(() => setThemeChoice("dark")).not.toThrow();
    await Promise.resolve();
  });
});

describe("theme-init.js (skrip sebelum CSS, tanpa kilatan)", () => {
  const script = readFileSync(new NodeURL("../../public/theme-init.js", import.meta.url), "utf8");
  const run = () => new Function(script)();

  const choices: ThemeChoice[] = ["system", "light", "dark", "tasku-light"];
  for (const choice of choices) {
    for (const osDark of [false, true]) {
      it(`pilihan ${choice}, OS ${osDark ? "dark" : "light"}: sama dengan applyTheme`, () => {
        installMatchMedia(osDark);
        if (choice !== "system") window.localStorage.setItem(THEME_STORAGE_KEY, choice);
        run();
        const fromScript = root().dataset.theme;
        const schemeFromScript = root().style.colorScheme;
        root().removeAttribute("data-theme");
        applyTheme(getThemeChoice());
        expect(fromScript).toBe(root().dataset.theme);
        expect(schemeFromScript).toBe(root().style.colorScheme);
      });
    }
  }

  it("localStorage tidak bisa dibaca: tetap memasang tema (dark)", () => {
    installMatchMedia(false);
    const original = Object.getOwnPropertyDescriptor(window, "localStorage")!;
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    try {
      run();
    } finally {
      Object.defineProperty(window, "localStorage", original);
    }
    expect(root().dataset.theme).toBe("dark");
  });

  it("index.html memuat skrip dari berkas (CSP melarang skrip inline) sebelum modul aplikasi", () => {
    const html = readFileSync(new NodeURL("../../index.html", import.meta.url), "utf8");
    expect(html).toMatch(/<script src="\.\/theme-init\.js"><\/script>/);
    expect(html).not.toMatch(/<script>(?!\s*<\/script>)/);
    expect(html.indexOf("theme-init.js")).toBeLessThan(html.indexOf("/src/main.tsx"));
  });
});
