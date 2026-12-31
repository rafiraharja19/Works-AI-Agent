// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select } from "@/components/ui/select";
import { Switch, SwitchRow } from "@/components/ui/switch";

/** Fase 29.2: keadaan baru kontrol pilihan (pending, indeterminate) dan keyboard RadioGroup/Select. */
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

describe("Switch pending", () => {
  it("marks aria-busy, ignores clicks, and stays focusable", () => {
    const onCheckedChange = vi.fn();
    render(<Switch checked={false} pending onCheckedChange={onCheckedChange} aria-label="Sync" />);
    const sw = screen.getByRole("switch", { name: "Sync" });
    expect(sw.getAttribute("aria-busy")).toBe("true");
    expect((sw as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(sw);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });

  it("has no aria-busy when idle and toggles", () => {
    const onCheckedChange = vi.fn();
    render(<Switch checked={false} onCheckedChange={onCheckedChange} aria-label="Sync" />);
    const sw = screen.getByRole("switch", { name: "Sync" });
    expect(sw.hasAttribute("aria-busy")).toBe(false);
    fireEvent.click(sw);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it("SwitchRow forwards pending", () => {
    render(<SwitchRow label="Notify" checked pending onCheckedChange={() => {}} />);
    expect(screen.getByRole("switch", { name: "Notify" }).getAttribute("aria-busy")).toBe("true");
  });
});

describe("Checkbox indeterminate", () => {
  it("sets the DOM indeterminate flag and draws the minus mark", () => {
    const { container } = render(<Checkbox checked={false} indeterminate onChange={() => {}} aria-label="All" />);
    expect((screen.getByRole("checkbox", { name: "All" }) as HTMLInputElement).indeterminate).toBe(true);
    expect(container.querySelector("[data-checkbox-box] svg")).toBeTruthy();
  });

  it("clears indeterminate when the prop goes away and reports the click", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Checkbox checked={false} indeterminate onChange={onChange} aria-label="All" />);
    rerender(<Checkbox checked={false} onChange={onChange} aria-label="All" />);
    const input = screen.getByRole("checkbox", { name: "All" }) as HTMLInputElement;
    expect(input.indeterminate).toBe(false);
    fireEvent.click(input);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("bare renders no label wrapper", () => {
    const { container } = render(<Checkbox bare checked onChange={() => {}} aria-label="One" />);
    expect(container.querySelector("label")).toBeNull();
    // Tanpa tinggi sentuh sempit sendiri: itu menurunkan kotak dari teks barisnya.
    expect(container.querySelector("span")?.className).not.toContain("max-md:");
  });
});

describe("RadioGroup", () => {
  it("exposes radios with aria-checked and moves with arrow keys", async () => {
    const onValueChange = vi.fn();
    render(
      <RadioGroup value="a" onValueChange={onValueChange} aria-label="Format">
        <RadioGroupItem value="a" aria-label="Alpha" />
        <RadioGroupItem value="b" aria-label="Beta" />
      </RadioGroup>,
    );
    expect(screen.getByRole("radiogroup", { name: "Format" })).toBeTruthy();
    const alpha = screen.getByRole("radio", { name: "Alpha" });
    expect(alpha.getAttribute("aria-checked")).toBe("true");
    alpha.focus();
    fireEvent.keyDown(alpha, { key: "ArrowDown" });
    await waitFor(() => expect(onValueChange).toHaveBeenCalledWith("b"));
  });
});

describe("RadioGroup border", () => {
  it("uses the control border token, the same as Checkbox (at least 3:1)", () => {
    render(
      <RadioGroup value="a" aria-label="Format">
        <RadioGroupItem value="b" aria-label="Beta" />
      </RadioGroup>,
    );
    expect(screen.getByRole("radio", { name: "Beta" }).className.split(" ")).toContain("border-emphasis");
  });
});

describe("Select keyboard", () => {
  it("opens with ArrowDown and closes with Escape without picking", () => {
    const onValueChange = vi.fn();
    render(<Select value="a" onValueChange={onValueChange} aria-label="Pick" options={[{ value: "a", label: "Alpha" }, { value: "b", label: "Beta" }]} />);
    const trigger = screen.getByRole("combobox", { name: "Pick" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
