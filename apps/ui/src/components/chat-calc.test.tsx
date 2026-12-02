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

describe("ChatCalc (25b.10)", () => {
  it("variabel = pil bulat bergaris, hasil = pil lembut token tanpa border", () => {
    renderCalc();
    const input = screen.getByRole("button", { name: /^P/ });
    expect(input.className).toContain("rounded-full");
    expect(input.className).not.toContain("accent/");
    const list = screen.getByRole("list", { name: "Formula variables" });
    const result = within(list).getByText("A").closest("span.rounded-full") as HTMLElement;
    expect(result.className).toContain("bg-accent/12");
    expect(result.className).not.toContain("border");
  });

  it("memilih variabel membuka penyunting: Apply primary menutup, Reset muncul setelah ubah nilai", () => {
    renderCalc();
    const chip = screen.getByRole("button", { name: /^P/ });
    fireEvent.click(chip);
    expect(chip.className).toContain("ring-2");
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    const field = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "200" } });
    expect(within(screen.getByRole("list", { name: "Formula variables" })).getByText("= 220")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(field.value).toBe("100");
    const apply = screen.getByRole("button", { name: "Apply" });
    expect(apply.getAttribute("data-variant")).toBe("primary");
    fireEvent.click(apply);
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("Compare scenarios menambah skenario: segmented + tombol + dan tabel perbandingan", () => {
    renderCalc();
    const compare = screen.getByRole("button", { name: "Compare scenarios" });
    expect(compare.getAttribute("data-variant")).toBe("secondary");
    fireEvent.click(compare);
    expect(screen.getByRole("radiogroup", { name: "Scenarios" })).toBeTruthy();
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
