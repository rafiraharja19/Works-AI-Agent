// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppearanceSection } from "@/components/settings/appearance-section";
import { APPEARANCE_STORAGE_KEY, applyAppearance } from "@/lib/appearance";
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
    expect((screen.getByRole("radio", { name: "System" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");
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
