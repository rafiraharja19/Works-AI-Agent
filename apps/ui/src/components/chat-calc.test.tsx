// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatCalcScope, InteractiveEquation } from "@/components/chat-calc";

const MODEL = {
  variables: [
    { id: "p", symbol: "P", label: "P", value: 100, unit: null, units: [] },
    { id: "r", symbol: "r", label: "r", value: 0.1, unit: null, units: [] },
    { id: "a", symbol: "A", label: "A", value: null, unit: null, units: [] },
  ],
  equations: [{ id: "e1", target: "a", expr: "p * (1 + r)", latex: "@{a} = @{p}(1 + @{r})" }],
};
const TEXT = "```calc\n" + JSON.stringify(MODEL) + "\n```\n[[calc:e1]]";

afterEach(cleanup);

function renderCalc() {
  return render(
    <ChatCalcScope text={TEXT} streaming={false}>
      <InteractiveEquation id="e1" />
    </ChatCalcScope>,
  );
}

const openChips = () => fireEvent.click(screen.getByRole("button", { name: "Variables" }));

describe("ChatCalc (25b.10)", () => {
  it("C6: chip variabel tersembunyi; tombol aria-expanded membuka/menutup tanpa mengubah hasil", () => {
    renderCalc();
    const toggle = screen.getByRole("button", { name: "Variables" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("list", { name: "Formula variables" })).toBeNull();
    const before = document.querySelector(".calc-substitution")?.textContent;
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("list", { name: "Formula variables" })).toBeTruthy();
    expect(document.querySelector(".calc-substitution")?.textContent).toBe(before);
    fireEvent.click(toggle);
    expect(screen.queryByRole("list", { name: "Formula variables" })).toBeNull();
  });

  it("C6: klik simbol rumus membuka chip dan memilih variabel", () => {
    const { container } = renderCalc();
    fireEvent.click(container.querySelector<HTMLElement>("[data-var='p']")!);
    expect(screen.getByRole("list", { name: "Formula variables" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^P/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("variabel = pil bulat bergaris, hasil = pil lembut token tanpa border", () => {
    renderCalc();
    openChips();
    const input = screen.getByRole("button", { name: /^P/ });
    expect(input.className).toContain("rounded-full");
    expect(input.className).not.toContain("accent/");
    const list = screen.getByRole("list", { name: "Formula variables" });
    const result = within(list).getByText("A").closest("span.rounded-full") as HTMLElement;
    expect(result.className).toContain("bg-accent-soft");
    expect(result.className).toContain("border-transparent");
    // revisi pemilik: angka dinamis (hasil dan nilai variabel) berkontras penuh, bukan muted.
    expect(result.lastElementChild!.className).toContain("text-foreground");
    expect(input.lastElementChild!.className).toContain("text-foreground");
    // revisi pemilik: hanya label yang bisa diklik membawa penanda hijau (dark); chip hasil tidak.
    expect(input.firstElementChild!.hasAttribute("data-calc-chip-label")).toBe(true);
    expect(result.firstElementChild!.hasAttribute("data-calc-chip-label")).toBe(false);
  });

  it("memilih variabel membuka penyunting: Apply primary menutup, Reset muncul setelah ubah nilai", () => {
    renderCalc();
    openChips();
    const chip = screen.getByRole("button", { name: /^P/ });
    fireEvent.click(chip);
    expect(chip.className).toContain("ring-2");
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    const field = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "200" } });
    expect(within(screen.getByRole("list", { name: "Formula variables" })).getByText("220")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(field.value).toBe("100");
    const apply = screen.getByRole("button", { name: "Apply" });
    expect(apply.getAttribute("data-variant")).toBe("primary");
    fireEvent.click(apply);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("urutan mockup: hasil terakhir tanpa \"=\", bilah alat lalu tab skenario lalu tabel", () => {
    renderCalc();
    openChips();
    const list = screen.getByRole("list", { name: "Formula variables" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((item) => item.firstElementChild!.firstElementChild!.textContent)).toEqual(["P", "r", "A"]);
    expect(list.textContent).not.toContain("=");
    const compare = screen.getByRole("button", { name: "Compare scenarios" });
    fireEvent.click(compare);
    const tabs = screen.getByRole("combobox", { name: "Scenarios" });
    const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(list, compare)).toBe(true);
    expect(follows(compare, tabs)).toBe(true);
    expect(follows(tabs, screen.getByRole("table"))).toBe(true);
    expect(screen.getByRole("button", { name: "Add scenario" }).getAttribute("data-variant")).toBe("secondary");
  });

  it("solver dan penyunting variabel saling menutup: tidak pernah dua primary", () => {
    const { container } = renderCalc();
    const primaries = () => container.querySelectorAll('[data-variant="primary"]').length;
    openChips();
    const chip = screen.getByRole("button", { name: /^P/ });
    fireEvent.click(chip);
    fireEvent.click(screen.getByRole("button", { name: "Find a value" }));
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
    expect(primaries()).toBe(1);
    fireEvent.click(chip);
    expect(screen.queryByRole("button", { name: "Solve" })).toBeNull();
    expect(primaries()).toBe(1);
  });

  it("Compare scenarios menambah skenario: menu + tombol + dan tabel perbandingan", () => {
    renderCalc();
    const compare = screen.getByRole("button", { name: "Compare scenarios" });
    expect(compare.getAttribute("data-variant")).toBe("secondary");
    fireEvent.click(compare);
    expect(screen.getByRole("combobox", { name: "Scenarios" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("button", { name: "Add scenario" })).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("Find a value membuka tiga isian sebaris dan tombol Solve primary", () => {
    renderCalc();
    fireEvent.click(screen.getByRole("button", { name: "Find a value" }));
    fireEvent.change(screen.getByLabelText(/Goal for A/), { target: { value: "220" } });
    const solve = screen.getByRole("button", { name: "Solve" });
    expect(solve.getAttribute("data-variant")).toBe("primary");
    fireEvent.click(solve);
    expect(screen.getByRole("status").textContent).toContain("set to");
  });
});
