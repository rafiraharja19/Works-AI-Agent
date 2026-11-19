// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BadgeList, Checkbox } from "@/components/kit";
import { PromptDialog } from "@/components/ui/prompt-dialog";
import { Combobox, Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

/** 14b.6c: perilaku keyboard dan ARIA primitif kontrol baru. Layout/ukuran dibuktikan sapuan, bukan jsdom. */
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

describe("Switch", () => {
  it("is a switch that toggles with click and reports aria-checked", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Switch aria-label="Notify" checked={false} onCheckedChange={onChange} />);
    const control = screen.getByRole("switch", { name: "Notify" });
    expect(control.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(control);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<Switch aria-label="Notify" checked onCheckedChange={onChange} />);
    expect(screen.getByRole("switch", { name: "Notify" }).getAttribute("aria-checked")).toBe("true");
  });

  it("does not fire when disabled", () => {
    const onChange = vi.fn();
    render(<Switch aria-label="Off" checked={false} disabled onCheckedChange={onChange} />);
    fireEvent.click(screen.getByRole("switch", { name: "Off" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("is a native button so Space and Enter activate it, and aria-checked mirrors the prop", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Switch aria-label="Keys" checked={false} onCheckedChange={onChange} />);
    const control = screen.getByRole("switch", { name: "Keys" });
    expect(control.tagName).toBe("BUTTON");
    expect(control.getAttribute("type")).toBe("button");
    fireEvent.click(control);
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(<Switch aria-label="Keys" checked onCheckedChange={onChange} />);
    expect(screen.getByRole("switch", { name: "Keys" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("switch", { name: "Keys" }));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("defaults to the 32x18 track and offers a 28x16 small size with a 12px knob", () => {
    const { rerender } = render(<Switch aria-label="Size" checked={false} onCheckedChange={() => {}} />);
    const def = screen.getByRole("switch", { name: "Size" });
    expect(def.getAttribute("data-size")).toBe("default");
    expect(def.className).toContain("w-8");
    expect(def.className).toContain("h-[18px]");
    expect(def.querySelector("span")?.className).toContain("h-3.5 w-3.5");
    rerender(<Switch aria-label="Size" size="sm" checked onCheckedChange={() => {}} />);
    const sm = screen.getByRole("switch", { name: "Size" });
    expect(sm.getAttribute("data-size")).toBe("sm");
    expect(sm.className).toContain("w-7");
    expect(sm.className).toContain("h-4");
    expect(sm.querySelector("span")?.className).toContain("h-3 w-3");
    expect(sm.querySelector("span")?.className).toContain("translate-x-3");
  });

  it("keeps disabled and click behaviour for the small size", () => {
    const onChange = vi.fn();
    render(<Switch aria-label="Small off" size="sm" checked={false} disabled onCheckedChange={onChange} />);
    const control = screen.getByRole("switch", { name: "Small off" });
    expect((control as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(control);
    expect(onChange).not.toHaveBeenCalled();
  });
});

const OPTIONS = [
  { value: "a", label: "Alpha", description: "first" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma", disabled: true },
  { value: "d", label: "Delta" },
];

describe("Select", () => {
  it("opens a listbox, marks the current option, and picks with the keyboard", () => {
    const onChange = vi.fn();
    render(<Select aria-label="Letter" value="a" onValueChange={onChange} options={OPTIONS} />);
    const trigger = screen.getByRole("combobox", { name: "Letter" });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    const list = screen.getByRole("listbox");
    expect(within(list).getAllByRole("option")).toHaveLength(4);
    expect(within(list).getByRole("option", { name: /Alpha/ }).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(list, { key: "ArrowDown" });
    fireEvent.keyDown(list, { key: "ArrowDown" }); // melewati opsi yang dinonaktifkan
    fireEvent.keyDown(list, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("d");
  });

  it("shows the placeholder when nothing matches the value", () => {
    render(<Select aria-label="Letter" value="" placeholder="Pick one" onValueChange={() => {}} options={OPTIONS} />);
    expect(screen.getByRole("combobox", { name: "Letter" }).textContent).toContain("Pick one");
  });
});

describe("Combobox", () => {
  it("filters options by typed text and reports empty results", () => {
    const onChange = vi.fn();
    render(<Combobox aria-label="Letter" value="" onValueChange={onChange} options={OPTIONS} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Letter" }));
    const filter = screen.getByRole("textbox", { name: "Filter options" });
    fireEvent.change(filter, { target: { value: "bet" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(filter, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("says so when nothing matches", () => {
    render(<Combobox aria-label="Letter" value="" onValueChange={() => {}} options={OPTIONS} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Letter" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Filter options" }), { target: { value: "zzz" } });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("No matches")).toBeTruthy();
  });
});

describe("Checkbox", () => {
  it("aligns the box with the first line of a multi-line label", () => {
    render(<Checkbox checked={false} onChange={() => {}} label="A long label that wraps" />);
    const label = screen.getByText("A long label that wraps").closest("label")!;
    expect(label.className).toContain("items-start");
    expect(label.className).not.toContain("items-center");
  });

  it("is a positioned box so the sr-only input never anchors to the app root (focus scroll bug)", () => {
    render(<Checkbox checked={false} onChange={() => {}} label="Notify" />);
    const input = screen.getByRole("checkbox");
    expect(input.className).toContain("sr-only");
    expect(input.closest("label")!.className).toContain("relative");
  });

  it("focusing the input does not scroll an overflow-hidden root", () => {
    const { container } = render(<div style={{ height: 40, overflow: "hidden" }} data-testid="root"><Checkbox checked={false} onChange={() => {}} label="Notify" /></div>);
    const root = container.firstChild as HTMLElement;
    screen.getByRole("checkbox").focus();
    expect(root.scrollTop).toBe(0);
  });
});

describe("BadgeList", () => {
  it("renders one badge for the main status and the rest as plain text", () => {
    render(<BadgeList items={[{ label: "Needs sign-in", tone: "warn" }, false, { label: "3 tools" }, { label: "Read only" }]} />);
    expect(screen.getByText("Needs sign-in").className).toContain("rounded-full");
    const rest = screen.getByText("3 tools · Read only");
    expect(rest.className).not.toContain("rounded-full");
  });

  it("renders nothing without items", () => {
    const { container } = render(<BadgeList items={[null, false]} />);
    expect(container.firstChild).toBeNull();
  });
});

describe("PromptDialog", () => {
  it("submits the trimmed value and cancels on request", () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    render(<PromptDialog open title="Duplicate" label="ID" initialValue="x-copy" confirmLabel="Duplicate" onSubmit={onSubmit} onCancel={onCancel} />);
    const input = screen.getByLabelText("ID") as HTMLInputElement;
    expect(input.value).toBe("x-copy");
    fireEvent.change(input, { target: { value: "  y-copy  " } });
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(onSubmit).toHaveBeenCalledWith("y-copy");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("returns focus to the element that had it before opening", async () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      const fallback = React.useRef<HTMLButtonElement>(null);
      return (
        <>
          <button onClick={() => setOpen(true)}>Open</button>
          <button ref={fallback}>Fallback</button>
          <PromptDialog open={open} title="T" label="L" returnFocusTo={fallback} onSubmit={() => setOpen(false)} onCancel={() => setOpen(false)} />
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("blocks an empty value", () => {
    const onSubmit = vi.fn();
    render(<PromptDialog open title="Name" label="Name" onSubmit={onSubmit} onCancel={() => {}} />);
    expect((screen.getByRole("button", { name: "OK" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
