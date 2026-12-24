// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Checkbox } from "@/components/kit";
import { DateTimeField, TimeField } from "@/components/ui/date-time-field";
import { FilePickButton } from "@/components/ui/file-pick-button";
import { Combobox, Select } from "@/components/ui/select";
import { SwitchRow } from "@/components/ui/switch";
import { formatDateTime, parseDateTime, parseTime } from "@/lib/date-time-parts";
import { pickOption, selectedLabel } from "@/test/pick-option";

/** 14b.17a: primitif tambahan dan penyesuaian. Layout/ukuran dibuktikan sapuan Electron, bukan jsdom. */
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});
afterEach(cleanup);

const OPTIONS = [
  { value: "a", label: "Alpha", description: "first" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma", disabled: true, title: "Needs a key" },
  { value: "d", label: "Delta" },
];

describe("Select (17a)", () => {
  it("memfokuskan daftar sekali saat dibuka dan tidak merebut fokus lagi saat induk render ulang (streaming, 17d)", () => {
    function Host({ tick }: { tick: number }) {
      return (
        <div data-tick={tick}>
          <button type="button">elsewhere</button>
          <Select aria-label="Pick" value="a" options={OPTIONS} onValueChange={() => undefined} />
        </div>
      );
    }
    const { rerender } = render(<Host tick={0} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Pick" }));
    const list = screen.getByRole("listbox");
    expect(document.activeElement).toBe(list);
    const focusSpy = vi.spyOn(list, "focus");
    for (let tick = 1; tick <= 5; tick += 1) rerender(<Host tick={tick} />);
    expect(screen.getByRole("listbox")).toBe(list);
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it("moves with Home and End over enabled options, and Escape closes and returns focus to the trigger", async () => {
    const onChange = vi.fn();
    render(<Select aria-label="Letter" value="b" onValueChange={onChange} options={OPTIONS} />);
    const trigger = screen.getByRole("combobox", { name: "Letter" });
    fireEvent.click(trigger);
    const list = screen.getByRole("listbox");
    fireEvent.keyDown(list, { key: "End" });
    fireEvent.keyDown(list, { key: "Home" });
    fireEvent.keyDown(list, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith("a");
    fireEvent.click(trigger);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("opens with the arrow keys from the trigger", () => {
    render(<Select aria-label="Letter" value="a" onValueChange={() => {}} options={OPTIONS} />);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Letter" }), { key: "ArrowDown" });
    expect(screen.getByRole("listbox")).toBeTruthy();
  });

  it("does not open or change when disabled, and cannot pick a disabled option (with its reason as tooltip)", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Select aria-label="Letter" value="a" disabled onValueChange={onChange} options={OPTIONS} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Letter" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    rerender(<Select aria-label="Letter" value="a" onValueChange={onChange} options={OPTIONS} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Letter" }));
    const gamma = screen.getByRole("option", { name: /Gamma/ });
    expect(gamma.getAttribute("aria-disabled")).toBe("true");
    expect(gamma.getAttribute("title")).toBe("Needs a key");
    fireEvent.click(gamma);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("carries name into FormData through a hidden input, and marks required semantically", () => {
    const { container } = render(
      <form>
        <Select aria-label="Letter" name="letter" required value="d" onValueChange={() => {}} options={OPTIONS} />
      </form>,
    );
    expect(new FormData(container.querySelector("form")!).get("letter")).toBe("d");
    expect(screen.getByRole("combobox", { name: "Letter" }).getAttribute("aria-required")).toBe("true");
  });

  it("has a compact 28 px size for chat blocks and keeps the label as tooltip when truncated", () => {
    render(<Select aria-label="Letter" size="sm" value="d" onValueChange={() => {}} options={OPTIONS} />);
    const trigger = screen.getByRole("combobox", { name: "Letter" });
    expect(trigger.className).toContain("h-7");
    expect(trigger.className).not.toContain("h-8");
    expect(within(trigger).getByText("Delta").getAttribute("title")).toBe("Delta");
  });

  it("can pick the empty value (filter that may be cleared)", () => {
    const onChange = vi.fn();
    render(<Select aria-label="Kind" value="x" onValueChange={onChange} options={[{ value: "", label: "All" }, { value: "x", label: "X" }]} />);
    pickOption("Kind", "All");
    expect(onChange).toHaveBeenCalledWith("");
  });
});

describe("Combobox (17a)", () => {
  it("filters, picks by Enter on the first match, and shows the placeholder for an unknown value", () => {
    const onChange = vi.fn();
    render(<Combobox aria-label="Letter" value="zzz" placeholder="Pick…" onValueChange={onChange} options={OPTIONS} />);
    expect(selectedLabel("Letter")).toBe("Pick…");
    pickOption("Letter", "Delta", { filter: "del" });
    expect(onChange).toHaveBeenCalledWith("d");
  });
});

describe("pickOption helper", () => {
  it("throws when the option does not exist, like selectOptions", () => {
    render(<Select aria-label="Letter" value="a" onValueChange={() => {}} options={OPTIONS} />);
    expect(() => pickOption("Letter", "Omega")).toThrow();
  });
});

describe("Checkbox (Works style)", () => {
  it("is still a real checkbox that toggles by click and shows the check only when checked", () => {
    const onChange = vi.fn();
    const { rerender, container } = render(<Checkbox checked={false} onChange={onChange} label="Remind me" />);
    const box = screen.getByRole("checkbox", { name: "Remind me" }) as HTMLInputElement;
    expect(box.className).toContain("sr-only");
    expect(container.querySelector("[data-checkbox-box] svg")).toBeNull();
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<Checkbox checked onChange={onChange} label="Remind me" />);
    const visual = container.querySelector("[data-checkbox-box]")!;
    expect(visual.querySelector("svg")).toBeTruthy();
    expect(visual.className).toContain("bg-primary");
    expect(visual.className).toContain("size-4");
    expect(visual.className).toContain("rounded-sm");
  });

  it("outlines the empty box with the input control line, not the faint card line", () => {
    const { container } = render(<Checkbox checked={false} onChange={() => {}} label="Remind me" />);
    const visual = container.querySelector("[data-checkbox-box]")!;
    expect(visual.className).toContain("border-emphasis"); // >= 3:1, dijaga design-tokens.test.ts
    expect(visual.className).not.toContain("border-border-strong");
  });

  it("is disabled and keeps the label alignment", () => {
    render(<Checkbox checked={false} disabled onChange={() => {}} label="Locked" />);
    expect((screen.getByRole("checkbox", { name: "Locked" }) as HTMLInputElement).disabled).toBe(true); // jsdom tetap menjalankan klik pada input nonaktif; peramban tidak
    expect(screen.getByText("Locked").closest("label")!.className).toContain("items-start");
  });
});

describe("date-time parsing", () => {
  it("accepts T or space, rejects impossible dates and times", () => {
    expect(parseDateTime("2026-11-04T14:30")).toEqual({ year: 2026, month: 11, day: 4, hour: 14, minute: 30 });
    expect(parseDateTime("2026-11-04 14:30")).toBeTruthy();
    expect(parseDateTime("2026-02-30 10:00")).toBeNull();
    expect(parseDateTime("2026-11-04 24:00")).toBeNull();
    expect(parseDateTime("2026-11-04 10:60")).toBeNull();
    expect(parseDateTime("tomorrow")).toBeNull();
    expect(formatDateTime({ year: 2026, month: 1, day: 5, hour: 7, minute: 3 })).toBe("2026-01-05T07:03");
    expect(parseTime("7:05")).toEqual({ hour: 7, minute: 5 });
    expect(parseTime("25:00")).toBeNull();
  });
});

describe("DateTimeField", () => {
  const field = (props: Partial<React.ComponentProps<typeof DateTimeField>> = {}) => {
    const onChange = vi.fn();
    render(<DateTimeField aria-label="When" value="2026-11-04T14:30" onChange={onChange} {...props} />);
    return { onChange, input: screen.getByRole("textbox", { name: "When" }) as HTMLInputElement };
  };

  it("shows the value readable, and commits a typed valid value on blur or Enter in the same ISO-local format", () => {
    const { onChange, input } = field();
    expect(input.value).toBe("2026-11-04 14:30");
    fireEvent.change(input, { target: { value: "2026-12-01 08:15" } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith("2026-12-01T08:15");
    fireEvent.change(input, { target: { value: "2026-12-02T09:00" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith("2026-12-02T09:00");
  });

  it("never reports an invalid value, marks the field invalid, and clears the mark when the value changes", () => {
    const onChange = vi.fn();
    const { rerender } = render(<DateTimeField aria-label="When" value="2026-11-04T14:30" onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "When" });
    fireEvent.change(input, { target: { value: "2026-13-40 99:99" } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    rerender(<DateTimeField aria-label="When" value="2026-11-05T10:00" onChange={onChange} />);
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect((input as HTMLInputElement).value).toBe("2026-11-05 10:00");
  });

  it("enforces min and max for typed values and disables out-of-range days", () => {
    const { onChange, input } = field({ min: "2026-11-10T09:00", max: "2026-11-20T18:00", value: "2026-11-12T10:00" });
    fireEvent.change(input, { target: { value: "2026-11-09 23:59" } });
    fireEvent.blur(input);
    fireEvent.change(input, { target: { value: "2026-11-21 00:00" } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Choose date and time" }));
    expect((screen.getByRole("gridcell", { name: "November 9, 2026" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("gridcell", { name: "November 21, 2026" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("gridcell", { name: "November 15, 2026" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("clears with an empty text, and flags it when required", () => {
    const { onChange, input } = field();
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenCalledWith("");
    cleanup();
    const required = field({ required: true, value: "" });
    fireEvent.blur(required.input);
    expect(required.input.getAttribute("aria-invalid")).toBe("true");
    expect(required.onChange).not.toHaveBeenCalled();
  });

  it("picks a day from the calendar keeping the time, and marks the selected and current day", () => {
    const { onChange } = field();
    fireEvent.click(screen.getByRole("button", { name: "Choose date and time" }));
    expect(screen.getByRole("grid", { name: "November 2026" })).toBeTruthy();
    expect(screen.getByRole("gridcell", { name: "November 4, 2026" }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("gridcell", { name: "November 20, 2026" }));
    expect(onChange).toHaveBeenCalledWith("2026-11-20T14:30");
  });

  it("starts at 09:00 when nothing is set, and navigates months", () => {
    const { onChange } = field({ value: "" });
    fireEvent.click(screen.getByRole("button", { name: "Choose date and time" }));
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    const grid = screen.getByRole("grid");
    const label = grid.getAttribute("aria-label")!;
    const [month, year] = label.split(" ");
    fireEvent.click(within(grid).getByRole("gridcell", { name: `${month} 10, ${year}` }));
    expect(onChange).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-10T09:00$/));
  });

  it("changes the time from the popover", () => {
    const { onChange } = field();
    fireEvent.click(screen.getByRole("button", { name: "Choose date and time" }));
    pickOption("Time hour", "16");
    expect(onChange).toHaveBeenLastCalledWith("2026-11-04T16:30");
  });

  it("moves the focused day with the arrow keys and across months with PageDown", async () => {
    field();
    fireEvent.click(screen.getByRole("button", { name: "Choose date and time" }));
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("November 5, 2026"));
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("November 12, 2026"));
    fireEvent.keyDown(grid, { key: "PageDown" });
    await waitFor(() => expect(screen.getByRole("grid").getAttribute("aria-label")).toBe("December 2026"));
  });

  it("carries name into FormData and does not open when disabled", () => {
    const { container } = render(
      <form>
        <DateTimeField aria-label="When" name="when" disabled value="2026-11-04T14:30" onChange={() => {}} />
      </form>,
    );
    expect(new FormData(container.querySelector("form")!).get("when")).toBe("2026-11-04T14:30");
    expect((screen.getByRole("button", { name: "Choose date and time" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("TimeField", () => {
  it("commits typed times as HH:mm, rejects invalid ones, and picks from the popover", () => {
    const onChange = vi.fn();
    render(<TimeField aria-label="At" value="08:00" onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "At" });
    fireEvent.change(input, { target: { value: "7:05" } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith("07:05");
    fireEvent.change(input, { target: { value: "25:00" } });
    fireEvent.blur(input);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(onChange).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Choose time" }));
    pickOption("Time minute", "45");
    expect(onChange).toHaveBeenLastCalledWith("08:45");
  });
});

describe("FilePickButton", () => {
  const pick = (input: HTMLInputElement, files: File[]) => {
    Object.defineProperty(input, "files", { configurable: true, value: files });
    fireEvent.change(input);
  };

  it("opens the hidden file input from the button, shows the chosen name, and reports the file", () => {
    const onPick = vi.fn();
    const { container } = render(<FilePickButton label="Import profile" accept=".json" onPick={onPick} />);
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    const click = vi.spyOn(input, "click");
    fireEvent.click(screen.getByRole("button", { name: "Import profile" }));
    expect(click).toHaveBeenCalled();
    expect(input.getAttribute("accept")).toBe(".json");
    const file = new File(["{}"], "profile.json", { type: "application/json" });
    pick(input, [file]);
    expect(onPick).toHaveBeenCalledWith(file);
    expect(screen.getByText("profile.json").getAttribute("title")).toBe("profile.json");
  });

  it("reports null when the dialog is cancelled after a choice, and ignores a first cancel", () => {
    const onPick = vi.fn();
    const { container } = render(<FilePickButton onPick={onPick} />);
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    pick(input, []);
    expect(onPick).not.toHaveBeenCalled();
    pick(input, [new File(["x"], "a.txt")]);
    pick(input, []);
    expect(onPick).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText("a.txt")).toBeNull();
  });

  it("resets the input after each pick so choosing the same file again still fires", () => {
    const { container } = render(<FilePickButton onPick={() => {}} />);
    const input = container.querySelector("input[type=file]") as HTMLInputElement;
    const reset = vi.fn();
    Object.defineProperty(input, "value", { configurable: true, get: () => "", set: reset });
    pick(input, [new File(["x"], "same.txt")]);
    expect(reset).toHaveBeenCalledWith("");
  });

  it("is disabled as a whole", () => {
    render(<FilePickButton disabled onPick={() => {}} />);
    expect((screen.getByRole("button", { name: "Choose file" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("positions its wrapper so the sr-only input stays inside the scroll container", () => {
    const { container } = render(<FilePickButton onPick={() => {}} />);
    // tanpa leluhur ber-posisi, input absolut memanjangkan akar aplikasi dan seluruh layout ikut tergulir
    expect((container.querySelector("input[type=file]") as HTMLElement).parentElement!.classList.contains("relative")).toBe(true);
  });
});

describe("SwitchRow", () => {
  it("names the switch from its label, links the description, and toggles from the switch or the label", () => {
    const onChange = vi.fn();
    render(<SwitchRow label="Enable the Email channel" description="Replies go out from your address." checked={false} onCheckedChange={onChange} />);
    const control = screen.getByRole("switch", { name: "Enable the Email channel" });
    expect(control.getAttribute("aria-describedby")).toBe(screen.getByText("Replies go out from your address.").id);
    fireEvent.click(control);
    expect(onChange).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByText("Enable the Email channel"));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("shows the state, and does nothing when disabled", () => {
    const onChange = vi.fn();
    const { rerender } = render(<SwitchRow label="Run code" checked onCheckedChange={onChange} />);
    expect(screen.getByRole("switch", { name: "Run code" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("switch", { name: "Run code" }).hasAttribute("aria-describedby")).toBe(false);
    rerender(<SwitchRow label="Run code" checked disabled onCheckedChange={onChange} />);
    fireEvent.click(screen.getByText("Run code"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
