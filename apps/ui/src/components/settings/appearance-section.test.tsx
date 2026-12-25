// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { APPEARANCE_STORAGE_KEY, TEXT_SIZE_VAR, applyAppearance, setAppearance } from "@/lib/appearance";
import { resetLocalFontsCache } from "@/lib/local-fonts";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { pickOption, selectedLabel } from "@/test/pick-option";

function stubOs(dark: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: query.includes("dark") ? dark : false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-text-size");
  document.documentElement.style.removeProperty(TEXT_SIZE_VAR);
  document.documentElement.removeAttribute("data-ui-font-custom");
  document.documentElement.style.removeProperty("--font-sans");
  document.documentElement.style.removeProperty("--font-display");
  document.documentElement.removeAttribute("data-code-font");
  document.documentElement.style.removeProperty("--font-code-user");
  delete window.works;
  resetLocalFontsCache();
  stubOs(false);
});

afterEach(cleanup);

describe("Appearance pane", () => {
  it("shows Theme and the sizes as menus with System and Medium selected, without segments", () => {
    render(<AppearanceSection />);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(selectedLabel("Theme")).toBe("System");
    expect(selectedLabel("Transcript text size")).toBe("Medium");
    expect(selectedLabel("Transcript width")).toBe("Medium");
  });

  it("choosing Dark applies data-theme immediately and stores the choice", () => {
    render(<AppearanceSection />);
    pickOption("Theme", "Dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(selectedLabel("Theme")).toBe("Dark");
  });

  it("choosing Light while the OS is dark keeps Light", () => {
    stubOs(true);
    render(<AppearanceSection />);
    pickOption("Theme", "Light");
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("choosing Large sets the reading text size and stores it", () => {
    render(<AppearanceSection />);
    pickOption("Transcript text size", "Large");
    expect(document.documentElement.dataset.textSize).toBe("18");
    expect(document.documentElement.style.getPropertyValue(TEXT_SIZE_VAR)).toBe("18px");
    expect(JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}").textSize).toBe(18);
  });

  it("Custom transcript text size steps by 1 px, accepts numeric input, and syncs live from Ctrl+Scroll/setAppearance", () => {
    render(<AppearanceSection />);
    pickOption("Transcript text size", "Custom");
    const input = screen.getByRole("spinbutton", { name: "Custom transcript text size" }) as HTMLInputElement;
    expect(input.value).toBe("16");

    fireEvent.click(screen.getByRole("button", { name: "Increase transcript text size" }));
    expect(input.value).toBe("17");
    expect(document.documentElement.style.getPropertyValue(TEXT_SIZE_VAR)).toBe("17px");

    fireEvent.change(input, { target: { value: "21" } });
    expect(document.documentElement.style.getPropertyValue(TEXT_SIZE_VAR)).toBe("21px");
    expect(JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}").textSize).toBe(21);

    fireEvent.click(screen.getByRole("button", { name: "Decrease transcript text size" }));
    expect(input.value).toBe("20");

    // Perubahan dari luar (mis. Ctrl+Scroll) langsung menyinkronkan tampilan
    act(() => {
      setAppearance({ textSize: 15 });
    });
    expect(input.value).toBe("15");
    expect(selectedLabel("Transcript text size")).toBe("Custom");
  });

  it("has no Settings size control (Settings is always full screen); an old stored value is ignored", () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ chatWidth: "wide", settingsSize: "fullscreen" }));
    render(<AppearanceSection />);
    expect(screen.queryByRole("combobox", { name: "Settings size" })).toBeNull();
    expect(selectedLabel("Transcript width")).toBe("Wide");
  });

  it("choosing Wide sets the transcript width and stores it", () => {
    render(<AppearanceSection />);
    pickOption("Transcript width", "Wide");
    expect(document.documentElement.dataset.chatWidth).toBe("wide");
    expect(JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}").chatWidth).toBe("wide");
  });

  it("choices survive a restart: a fresh mount reads them back", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "sm" }));
    render(<AppearanceSection />);
    expect(selectedLabel("Theme")).toBe("Light");
    expect(selectedLabel("Transcript text size")).toBe("Small");
  });
});

describe("text size", () => {
  it("an unknown stored value falls back to Medium (attribute removed)", () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "huge" }));
    applyAppearance();
    expect(document.documentElement.hasAttribute("data-text-size")).toBe(false);
  });
});

describe("UI zoom", () => {
  const stubDesktop = (level: number) => {
    const setZoom = vi.fn(async (next: number) => next);
    Object.assign(window, { works: { desktop: { setZoom, getZoom: async () => level, onZoomChanged: () => () => {} } } });
    return setZoom;
  };
  afterEach(() => Reflect.deleteProperty(window, "works"));

  it("shows the percent and sends half steps and Reset to the desktop", async () => {
    const setZoom = stubDesktop(0.5);
    render(<AppearanceSection />);
    await screen.findByText("110%");
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(setZoom.mock.calls.map(([level]) => level)).toEqual([1, 0, 0]);
  });

  it("disables Zoom in at the upper bound", async () => {
    stubDesktop(5);
    render(<AppearanceSection />);
    await screen.findByText("249%");
    expect((screen.getByRole("button", { name: "Zoom in" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("is absent outside the desktop app", () => {
    render(<AppearanceSection />);
    expect(screen.queryByText("UI zoom")).toBeNull();
  });
});

describe("fonts and motion", () => {
  const html = document.documentElement;
  afterEach(() => ["data-ui-font", "data-response-font", "data-motion"].forEach((a) => html.removeAttribute(a)));

  it("Interface font and Response font pick from a list and set their data attributes", () => {
    render(<AppearanceSection />);
    fireEvent.click(screen.getByRole("combobox", { name: "Interface font" }));
    fireEvent.click(screen.getByRole("option", { name: /System UI/ }));
    expect(html.getAttribute("data-ui-font")).toBe("system");
    fireEvent.click(screen.getByRole("combobox", { name: "Response font" }));
    fireEvent.click(screen.getByRole("option", { name: /Match interface/ }));
    expect(html.getAttribute("data-response-font")).toBe("match");
    const saved = JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}");
    expect(saved).toMatchObject({ uiFont: "system", responseFont: "match" });
  });

  it("Interface font: Geist is the default and Inter stays selectable with its registered face", () => {
    resetLocalFontsCache();
    render(<AppearanceSection />);
    const box = screen.getByRole("combobox", { name: "Interface font" });
    expect(box.textContent).toBe("Default (Geist)");
    fireEvent.click(box);
    fireEvent.click(screen.getByRole("option", { name: "Inter" }));
    expect(html.style.getPropertyValue("--font-sans").startsWith('"Inter Variable"')).toBe(true);
  });

  it("Code font size picks 11-16 px (13 default) and sets data-code-size", () => {
    render(<AppearanceSection />);
    fireEvent.click(screen.getByRole("combobox", { name: "Code font size" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["11 px", "12 px", "13 pxDefault", "14 px", "15 px", "16 px"]);
    fireEvent.click(screen.getByRole("option", { name: /16 px/ }));
    expect(html.getAttribute("data-code-size")).toBe("16");
    html.removeAttribute("data-code-size");
  });

  it("Code font: Combobox lists Default plus installed monospace fonts; picking one sets --font-code-user", async () => {
    resetLocalFontsCache();
    // Canvas tiruan: hanya nama berawalan "Mono" berlebar sama.
    HTMLCanvasElement.prototype.getContext = (() => {
      let font = "";
      return {
        set font(v: string) {
          font = v;
        },
        measureText: (text: string) => ({ width: /"Mono/.test(font) ? text.length * 8 : text === "iiii" ? 20 : 40 }),
      };
    }) as never;
    (window as unknown as { queryLocalFonts: () => Promise<{ family: string }[]> }).queryLocalFonts = async () => [{ family: "Mono One" }, { family: "Arial" }, { family: "Mono One" }, { family: "Mono Two" }];
    render(<AppearanceSection />);
    const box = screen.getByRole("combobox", { name: "Code font" });
    await waitFor(() => fireEvent.click(box) ?? expect(screen.getAllByRole("option").length).toBe(5));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Default (JetBrains Mono)", "Geist Mono", "Fira Code", "Mono One", "Mono Two"]);
    fireEvent.click(screen.getByRole("option", { name: "Mono Two" }));
    expect(html.style.getPropertyValue("--font-code-user")).toBe('"Mono Two"');
    delete (window as unknown as { queryLocalFonts?: unknown }).queryLocalFonts;
    html.removeAttribute("data-code-font");
  });

  it("Code font: without queryLocalFonts Default, bundled fonts, and a stored value are shown (no 'not installed' mark)", () => {
    resetLocalFontsCache();
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ codeFont: "Cascadia Code" }));
    render(<AppearanceSection />);
    const box = screen.getByRole("combobox", { name: "Code font" });
    expect(box.textContent).toBe("Cascadia Code");
    fireEvent.click(box);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Default (JetBrains Mono)", "Geist Mono", "Fira Code", "Cascadia Code"]);
  });

  it("Interface font: OS font from IPC applies live to --font-sans, persists, and missing OS font falls back to default", async () => {
    resetLocalFontsCache();
    window.works = {
      desktop: {
        listSystemFonts: async () => ["Arial", "Segoe UI"],
      } as never,
    };
    render(<AppearanceSection />);
    const box = screen.getByRole("combobox", { name: "Interface font" });
    await waitFor(() => {
      fireEvent.click(box);
      expect(screen.getByRole("option", { name: "Segoe UI" })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("option", { name: "Segoe UI" }));
    expect(html.hasAttribute("data-ui-font-custom")).toBe(true);
    expect(html.style.getPropertyValue("--font-sans")).toContain('"Segoe UI"');
    expect(JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}").uiFontFamily).toBe("Segoe UI");

    // Simulasikan restart dengan font tersimpan yang sudah dicabut dari OS -> jatuh kembali ke bawaan tanpa galat
    cleanup();
    resetLocalFontsCache();
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ uiFontFamily: "Removed Font", codeFont: "Removed Mono" }));
    window.works = {
      desktop: {
        listSystemFonts: async () => ["Arial", "Segoe UI"],
      } as never,
    };
    render(<AppearanceSection />);
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}");
      expect(saved.uiFontFamily).toBe("");
      expect(saved.codeFont).toBe("");
    });
    expect(html.hasAttribute("data-ui-font-custom")).toBe(false);
    expect(html.hasAttribute("data-code-font")).toBe(false);
  });

  it("Motion defaults to System; Reduced and Full set data-motion, System removes it", () => {
    render(<AppearanceSection />);
    expect(selectedLabel("Motion")).toBe("System");
    pickOption("Motion", "Reduced");
    expect(html.getAttribute("data-motion")).toBe("reduced");
    pickOption("Motion", "Full");
    expect(html.getAttribute("data-motion")).toBe("full");
    pickOption("Motion", "System");
    expect(html.hasAttribute("data-motion")).toBe(false);
  });

  it("styles.css: Reduced forces animations off and Full overrides the OS preference", () => {
    const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
    expect(css).toMatch(/:root\[data-motion="reduced"\] \*,/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*:root:not\(\[data-motion="full"\]\)/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\)\s*\{\s*:root:not\(\[data-motion="reduced"\]\)/);
    expect(css).toMatch(/\.chat-prose > :is\(p, ul[^{]*\{\s*font-family: var\(--font-response\)/);
  });

  it("Show line numbers switch is on by default and saves the choice", () => {
    render(<AppearanceSection />);
    const toggle = screen.getByRole("switch", { name: "Show line numbers" });
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(toggle);
    expect(JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY)!).showLineNumbers).toBe(false);
  });

  it("follows the mockup order: General and Code sections with rows in mockup order", () => {
    Object.assign(window, { works: { desktop: { setZoom: async () => 0, getZoom: async () => 0, onZoomChanged: () => () => {} } } });
    const { container } = render(<AppearanceSection />);
    expect(Array.from(container.querySelectorAll("h2")).map((h) => h.textContent)).toEqual(["General", "Code"]);
    const labels = Array.from(container.querySelectorAll("label")).map((l) => l.textContent);
    const order = ["Theme", "Interface font", "UI zoom", "Response font", "Transcript text size", "Transcript width", "Motion", "Show line numbers", "Code font", "Code font size"];
    const idx = order.map((l) => labels.indexOf(l));
    expect(idx.every((n) => n >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    Reflect.deleteProperty(window, "works");
  });

  it("Theme menu lists every theme in order and keeps the current theme icon beside it", () => {
    render(<AppearanceSection />);
    const icon = () => screen.getByTestId("theme-icon").querySelector("svg")!.getAttribute("class");
    const before = icon();
    fireEvent.click(screen.getByRole("combobox", { name: "Theme" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["System", "Light", "Dark", "Tasku light"]);
    fireEvent.click(screen.getByRole("option", { name: "Dark" }));
    expect(icon()).not.toBe(before);
  });

  it("describes Code font size and Motion with the mockup wording", () => {
    render(<AppearanceSection />);
    expect(screen.getByText("Applies to open files, diffs, code blocks, command output, and the terminal.")).toBeTruthy();
    expect(screen.getByText("System follows your operating system.")).toBeTruthy();
  });
});
