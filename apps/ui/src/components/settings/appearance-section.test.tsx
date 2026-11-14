// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { APPEARANCE_STORAGE_KEY, applyAppearance } from "@/lib/appearance";
import { resetLocalFontsCache } from "@/lib/local-fonts";
import { THEME_STORAGE_KEY } from "@/lib/theme";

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
  stubOs(false);
});

afterEach(cleanup);

describe("Appearance pane", () => {
  it("shows Theme and Transcript text size as radio groups with System and Medium selected", () => {
    render(<AppearanceSection />);
    const theme = screen.getByRole("radiogroup", { name: "Theme" });
    expect(theme).toBeTruthy();
    expect((within(theme).getByRole("radio", { name: "System" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Light" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Dark" })).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Transcript text size" })).toBeTruthy();
    expect((within(screen.getByRole("radiogroup", { name: "Transcript text size" })).getByRole("radio", { name: "Medium" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");
    expect((within(screen.getByRole("radiogroup", { name: "Transcript width" })).getByRole("radio", { name: "Medium" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");
  });

  it("choosing Dark applies data-theme immediately and stores the choice", () => {
    render(<AppearanceSection />);
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect((screen.getByRole("radio", { name: "Dark" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");
  });

  it("choosing Light while the OS is dark keeps Light", () => {
    stubOs(true);
    render(<AppearanceSection />);
    fireEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("choosing Large sets the reading text size and stores it", () => {
    render(<AppearanceSection />);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Transcript text size" })).getByRole("radio", { name: "Large" }));
    expect(document.documentElement.dataset.textSize).toBe("lg");
    expect(JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}").textSize).toBe("lg");
  });

  it("choosing Wide sets the transcript width and stores it", () => {
    render(<AppearanceSection />);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Transcript width" })).getByRole("radio", { name: "Wide" }));
    expect(document.documentElement.dataset.chatWidth).toBe("wide");
    expect(JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}").chatWidth).toBe("wide");
  });

  it("choices survive a restart: a fresh mount reads them back", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "light");
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "sm" }));
    render(<AppearanceSection />);
    expect((screen.getByRole("radio", { name: "Light" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");
    expect((within(screen.getByRole("radiogroup", { name: "Transcript text size" })).getByRole("radio", { name: "Small" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");
  });
});

describe("text size", () => {
  it("an unknown stored value falls back to Medium (attribute removed)", () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "huge" }));
    applyAppearance();
    expect(document.documentElement.hasAttribute("data-text-size")).toBe(false);
  });
});

describe("interface text size", () => {
  it("defaults to Default, and picking Large sets data-ui-size and stores it", () => {
    document.documentElement.removeAttribute("data-ui-size");
    render(<AppearanceSection />);
    expect(screen.getByRole("radiogroup", { name: "Interface text size" })).toBeTruthy();
    const group = screen.getByRole("radiogroup", { name: "Interface text size" });
    const radio = (name: string) => Array.from(group.querySelectorAll('[role="radio"]')).find((el) => el.textContent === name) as HTMLElement;
    expect(radio("Default").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(radio("Large"));
    expect(document.documentElement.getAttribute("data-ui-size")).toBe("large");
    expect(window.localStorage.getItem("works.uiSize")).toBe("large");
    expect(radio("Large").getAttribute("aria-checked")).toBe("true");
    document.documentElement.removeAttribute("data-ui-size");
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
    await waitFor(() => fireEvent.click(box) ?? expect(screen.getAllByRole("option").length).toBe(3));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Default (JetBrains Mono)", "Mono One", "Mono Two"]);
    fireEvent.click(screen.getByRole("option", { name: "Mono Two" }));
    expect(html.style.getPropertyValue("--font-code-user")).toBe('"Mono Two"');
    delete (window as unknown as { queryLocalFonts?: unknown }).queryLocalFonts;
    html.removeAttribute("data-code-font");
  });

  it("Code font: without queryLocalFonts only Default and a stored value are shown (no 'not installed' mark)", () => {
    resetLocalFontsCache();
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ codeFont: "Fira Code" }));
    render(<AppearanceSection />);
    const box = screen.getByRole("combobox", { name: "Code font" });
    expect(box.textContent).toBe("Fira Code");
    fireEvent.click(box);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Default (JetBrains Mono)", "Fira Code"]);
  });

  it("Motion defaults to System; Reduced and Full set data-motion, System removes it", () => {
    render(<AppearanceSection />);
    const group = screen.getByRole("radiogroup", { name: "Motion" });
    expect(within(group).getByRole("radio", { name: "System" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(group).getByRole("radio", { name: "Reduced" }));
    expect(html.getAttribute("data-motion")).toBe("reduced");
    fireEvent.click(within(group).getByRole("radio", { name: "Full" }));
    expect(html.getAttribute("data-motion")).toBe("full");
    fireEvent.click(within(group).getByRole("radio", { name: "System" }));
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
    const { container } = render(<AppearanceSection />);
    expect(Array.from(container.querySelectorAll("h2")).map((h) => h.textContent)).toEqual(["General", "Code"]);
    const labels = Array.from(container.querySelectorAll("label")).map((l) => l.textContent);
    const order = ["Theme", "Interface font", "Interface text size", "Response font", "Transcript text size", "Transcript width", "Settings size", "Motion", "Show line numbers", "Code font", "Code font size"];
    const idx = order.map((l) => labels.indexOf(l));
    expect(idx.every((n) => n >= 0)).toBe(true);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  });

  it("Theme is three icon-only options named System, Light and Dark", () => {
    render(<AppearanceSection />);
    const group = screen.getByRole("radiogroup", { name: "Theme" });
    for (const name of ["System", "Light", "Dark"]) {
      const radio = within(group).getByRole("radio", { name });
      expect(radio.getAttribute("title")).toBe(name);
      expect(radio.textContent).toBe("");
    }
  });

  it("describes Code font size and Motion with the mockup wording", () => {
    render(<AppearanceSection />);
    expect(screen.getByText("Applies to open files, diffs, code blocks, command output, and the terminal.")).toBeTruthy();
    expect(screen.getByText("System follows your operating system.")).toBeTruthy();
  });
});
