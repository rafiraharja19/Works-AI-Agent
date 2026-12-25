// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FontAutocomplete, type FontOption } from "@/components/settings/font-autocomplete";

afterEach(cleanup);

const OPTIONS: FontOption[] = [
  { value: "preset:default", label: "Default (Inter)", fontFamily: "var(--font-sans)", group: "Presets" },
  { value: "preset:system", label: "System UI", fontFamily: "ui-sans-serif, sans-serif", group: "Presets" },
  { value: "family:Cascadia Code", label: "Cascadia Code", fontFamily: '"Cascadia Code", sans-serif', group: "System" },
  { value: "family:Segoe UI", label: "Segoe UI", fontFamily: '"Segoe UI", sans-serif', group: "System" },
];

describe("FontAutocomplete (Fase 28.3)", () => {
  it("opens, filters by query, and shows empty state when no font matches", () => {
    const onChange = vi.fn();
    render(<FontAutocomplete aria-label="Interface font" value="preset:default" options={OPTIONS} onValueChange={onChange} />);

    const trigger = screen.getByRole("combobox", { name: "Interface font" });
    expect(trigger.textContent).toBe("Default (Inter)");

    fireEvent.click(trigger);
    expect(screen.getAllByRole("option")).toHaveLength(4);
    expect(screen.getByText("Presets")).toBeTruthy();
    expect(screen.getByText("System")).toBeTruthy();

    const search = screen.getByRole("textbox", { name: "Search fonts" });
    fireEvent.change(search, { target: { value: "segoe" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Segoe UI"]);

    fireEvent.change(search, { target: { value: "does-not-exist" } });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("No matching fonts")).toBeTruthy();
  });

  it("updates live preview on hover and keyboard navigation, then selects with Enter", () => {
    const onChange = vi.fn();
    render(
      <FontAutocomplete
        aria-label="Code font"
        value="preset:default"
        options={OPTIONS}
        previewSample="const fn = (x: number) => x !== 0;"
        onValueChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole("combobox", { name: "Code font" }));
    const preview = screen.getByTestId("font-live-preview");
    expect(preview.textContent).toContain("Default (Inter)");
    expect(preview.textContent).toContain("const fn = (x: number) => x !== 0;");

    const search = screen.getByRole("textbox", { name: "Search fonts" });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(preview.textContent).toContain("System UI");

    fireEvent.keyDown(search, { key: "End" });
    expect(preview.textContent).toContain("Segoe UI");

    fireEvent.mouseEnter(screen.getByRole("option", { name: "Cascadia Code" }));
    expect(preview.textContent).toContain("Cascadia Code");

    fireEvent.keyDown(search, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("family:Cascadia Code");
  });

  it("shows loading indicator while system fonts are loading", () => {
    render(<FontAutocomplete aria-label="Interface font" value="preset:default" options={OPTIONS} loading onValueChange={() => undefined} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Interface font" }));
    expect(screen.getByText("Loading system fonts…")).toBeTruthy();
  });
});

describe("menu trigger icon (T6)", () => {
  it("uses the same down chevron as Select", () => {
    render(<FontAutocomplete aria-label="Interface font" value="preset:default" options={OPTIONS} onValueChange={vi.fn()} />);
    expect(screen.getByRole("combobox", { name: "Interface font" }).querySelector("svg.lucide-chevron-down")).toBeTruthy();
  });
});
