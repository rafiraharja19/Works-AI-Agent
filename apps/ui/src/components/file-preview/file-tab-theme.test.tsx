/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceTab } from "@/lib/workspace";
import { FileTab } from "./file-tab";
import { remembered } from "./remembered";

const apiJson = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), apiJson }));

const KEY = "works.filePreviewTheme";
const tab = (filePath: string): WorkspaceTab => ({ id: `t-${filePath}`, kind: "file-preview", title: filePath, isPinned: false, color: null, status: "idle", filePath });

beforeEach(() => {
  remembered.clear();
  localStorage.clear();
  document.documentElement.dataset.theme = "dark";
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  window.works = {
    desktop: {
      files: {
        read: vi.fn((path: string) => Promise.resolve({ ok: true, path, size: 6, mtimeMs: 1, binary: false, content: "# Plan" })),
        watch: vi.fn().mockResolvedValue({ ok: true, id: 7 }),
        unwatch: vi.fn().mockResolvedValue(undefined),
        onChanged: vi.fn(() => () => undefined),
      },
    } as never,
  };
  apiJson.mockResolvedValue({ work_folder: "D:\\Garden" });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.works;
  delete document.documentElement.dataset.theme;
});

async function open(path = "D:\\Garden\\README.md") {
  const view = render(<FileTab tab={tab(path)} />);
  await waitFor(() => expect(within(view.container).queryByText("Loading file…")).toBeNull());
  return view;
}

async function openThemeMenu(more: HTMLElement) {
  fireEvent.keyDown(more, { key: "Enter" });
  fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Preview theme" }), { key: "ArrowRight" });
  return screen.findAllByRole("menuitemradio");
}

const choose = async (name: string, more = screen.getByRole("button", { name: "More actions" })) => {
  await openThemeMenu(more);
  fireEvent.click(screen.getByRole("menuitemradio", { name }));
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
};

describe("Tema pratinjau berkas (34.18e)", () => {
  it("bawaan Same as Works: tidak ada wadah bertema", async () => {
    const view = await open();
    const items = await openThemeMenu(screen.getByRole("button", { name: "More actions" }));
    expect(items.map((item) => [item.textContent, item.getAttribute("aria-checked")])).toEqual([
      ["Same as Works", "true"],
      ["Light", "false"],
      ["Dark", "false"],
    ]);
    expect(view.container.querySelector("[data-theme]")).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("Light: hanya isi berkas yang bertema, diingat, dan Same as Works mengembalikannya", async () => {
    const view = await open();
    await choose("Light");
    const scope = view.container.querySelector<HTMLElement>("[data-theme]")!;
    expect(scope.dataset.theme).toBe("light");
    expect(scope.style.colorScheme).toBe("light");
    expect(scope.contains(screen.getByRole("heading", { name: "Plan" }))).toBe(true);
    expect(scope.contains(screen.getByRole("button", { name: "More actions" }))).toBe(false);
    expect(localStorage.getItem(KEY)).toBe("light");

    cleanup();
    remembered.clear();
    const next = await open("D:\\Garden\\other.md");
    expect(next.container.querySelector<HTMLElement>("[data-theme]")!.dataset.theme).toBe("light");
    await choose("Same as Works");
    expect(next.container.querySelector("[data-theme]")).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("dua tab berkas yang tampil bersamaan ikut berganti", async () => {
    const left = await open("D:\\Garden\\a.md");
    const right = await open("D:\\Garden\\b.md");
    await choose("Dark", within(left.container).getByRole("button", { name: "More actions" }));
    expect(right.container.querySelector<HTMLElement>("[data-theme]")!.dataset.theme).toBe("dark");
  });
});

/** styles.css: token berlaku pada wadah, dan `dark:` tidak bocor ke wadah terang. */
describe("Tema wadah di styles.css", () => {
  const css = readFileSync(join(__dirname, "../../styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const variant = /@custom-variant dark \((.+)\);/.exec(css)![1].replace("&", "*");
  // Selektor semua blok yang memuat deklarasi `declaration`.
  const selectors = (declaration: string) => [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].filter(([, , body]) => body.includes(declaration)).map(([, selector]) => selector.trim());

  function scene(root: string, scope?: string) {
    document.documentElement.dataset.theme = root;
    document.body.innerHTML = `<div id="scope"${scope ? ` data-theme="${scope}"` : ""}><p id="child"></p></div><p id="outside"></p>`;
    return { scope: document.getElementById("scope")!, child: document.getElementById("child")!, outside: document.getElementById("outside")! };
  }
  afterEach(() => (document.body.innerHTML = ""));

  it("token gelap/terang dan kontras tinggi dipakai oleh wadah", () => {
    const light = scene("dark", "light").scope;
    expect(selectors("--bg: #ffffff;").some((s) => light.matches(s))).toBe(true);
    expect(selectors("--bg: #0a0a0a;").some((s) => light.matches(s))).toBe(false);
    const dark = scene("light", "dark").scope;
    expect(selectors("--bg: #0a0a0a;").some((s) => dark.matches(s))).toBe(true);
    for (const [root, scoped] of [["dark", "light"], ["light", "dark"]]) {
      const element = scene(root, scoped).scope;
      document.documentElement.dataset.contrast = "more";
      // Blok dasar, blok atribut kontras tinggi, dan blok media query-nya.
      expect(selectors("--disabled-fg:").filter((s) => element.matches(s))).toHaveLength(3);
      delete document.documentElement.dataset.contrast;
    }
  });

  it("`dark:` mengikuti wadah, bukan root", () => {
    const light = scene("dark", "light");
    expect([light.scope, light.child, light.outside].map((e) => e.matches(variant))).toEqual([false, false, true]);
    const dark = scene("light", "dark");
    expect([dark.scope, dark.child, dark.outside].map((e) => e.matches(variant))).toEqual([true, true, false]);
    const plain = scene("dark");
    expect([plain.scope, plain.child].map((e) => e.matches(variant))).toEqual([true, true]);
  });
});
