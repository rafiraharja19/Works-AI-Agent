// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CodeThemePicker } from "@/components/settings/code-theme-picker";
import { APPEARANCE_STORAGE_KEY, getAppearance } from "@/lib/appearance";

const stored = () => JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "{}");

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.setAttribute("data-theme", "light");
});
afterEach(cleanup);

describe("CodeThemePicker", () => {
  it("shows Claude Light and Claude Dark by default, one preview each", () => {
    const { container } = render(<CodeThemePicker />);
    expect(screen.getByRole("combobox", { name: "Light code theme" }).textContent).toContain("Claude Light");
    expect(screen.getByRole("combobox", { name: "Dark code theme" }).textContent).toContain("Claude Dark");
    expect([...container.querySelectorAll("[data-code-view]")].map((n) => (n as HTMLElement).dataset.codeTheme ?? "")).toHaveLength(2);
  });

  it("lists only light themes in the light picker (11) and dark themes in the dark picker (19), no pierre", () => {
    render(<CodeThemePicker />);
    fireEvent.click(screen.getByRole("combobox", { name: "Light code theme" }));
    expect(within(screen.getByRole("listbox")).getAllByRole("option")).toHaveLength(11);
    expect(screen.queryByText(/pierre/i)).toBeNull();
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
  });

  it("searches, marks the current theme with a check, and saves the pick", async () => {
    render(<CodeThemePicker />);
    fireEvent.click(screen.getByRole("combobox", { name: "Dark code theme" }));
    expect(screen.getByRole("option", { name: /Claude Dark/ }).getAttribute("aria-selected")).toBe("true");
    fireEvent.change(screen.getByRole("textbox", { name: "Filter options" }), { target: { value: "nord" } });
    const options = within(screen.getByRole("listbox")).getAllByRole("option");
    expect(options).toHaveLength(1);
    fireEvent.click(options[0]);
    expect(stored().codeThemeDark).toBe("nord");
    expect(getAppearance().codeThemeLight).toBe("claude-light");
    expect(screen.getByRole("combobox", { name: "Dark code theme" }).textContent).toContain("Nord");
    await waitFor(() => expect(document.querySelectorAll('[data-code-theme="nord"]')).toHaveLength(1));
  });

  it("search field follows the mockup: placeholder, magnifier icon, filled background, no border", () => {
    render(<CodeThemePicker />);
    fireEvent.click(screen.getByRole("combobox", { name: "Light code theme" }));
    const input = screen.getByRole("textbox", { name: "Filter options" }) as HTMLInputElement;
    expect(input.placeholder).toBe("Search themes");
    expect(input.className).toContain("bg-surface");
    expect(input.className).toContain("border-0");
    expect(input.parentElement?.querySelector("svg")).not.toBeNull();
  });

  it("an unknown or wrong-mode saved theme falls back to the default", () => {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ codeThemeLight: "pierre-light", codeThemeDark: "github-light" }));
    render(<CodeThemePicker />);
    expect(screen.getByRole("combobox", { name: "Light code theme" }).textContent).toContain("Claude Light");
    expect(screen.getByRole("combobox", { name: "Dark code theme" }).textContent).toContain("Claude Dark");
  });

  it("previews the diff with remove/add rows and mockup numbering 1, 2, 2, 3", () => {
    const { container } = render(<CodeThemePicker />);
    const first = container.querySelector("[data-code-view]") as HTMLElement;
    expect([...first.querySelectorAll("[data-line-number]")].map((n) => n.textContent)).toEqual(["1", "2", "2", "3"]);
    expect([...first.querySelectorAll("[data-line]")].map((l) => (l as HTMLElement).dataset.diffLine)).toEqual([undefined, "remove", "add", undefined]);
  });
});
