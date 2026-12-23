// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "@/components/ui/segmented-control";

const OPTIONS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma" },
] as const;

afterEach(cleanup);

describe("SegmentedControl", () => {
  it("menandai pilihan aktif dengan aria-checked dan panah kanan/kiri memindah pilihan", async () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Mode" value="a" options={OPTIONS} onChange={onChange} />);

    const alpha = screen.getByRole("radio", { name: "Alpha" });
    const beta = screen.getByRole("radio", { name: "Beta" });
    expect(alpha.getAttribute("aria-checked")).toBe("true");
    expect(beta.getAttribute("aria-checked")).toBe("false");

    // Radix memindah fokus lewat setTimeout; klik (pemilihan) terjadi saat fokus berpindah.
    alpha.focus();
    fireEvent.keyDown(alpha, { key: "ArrowRight" });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("b"));

    fireEvent.keyDown(alpha, { key: "ArrowLeft" });
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith("c")); // loop ke pilihan terakhir
  });

  it("varian default: track surface-2, pilihan aktif bg-background, label 13 px", () => {
    render(<SegmentedControl label="Mode" value="b" options={OPTIONS} onChange={() => {}} />);
    const group = screen.getByRole("radiogroup", { name: "Mode" });
    const beta = screen.getByRole("radio", { name: "Beta" });

    expect(group.className).toContain("bg-surface-2");
    expect(group.className).toContain("rounded-control");
    expect(beta.className).toContain("text-control");
    expect(beta.className).toContain("flex-1");
    expect(beta.className).toContain("data-[state=checked]:bg-background");
  });

  it("varian inbox: track surface, pilihan aktif berhairline, label footnote", () => {
    render(<SegmentedControl label="Mode" variant="inbox" value="b" options={OPTIONS} onChange={() => {}} />);
    const group = screen.getByRole("radiogroup", { name: "Mode" });
    const beta = screen.getByRole("radio", { name: "Beta" });

    expect(group.getAttribute("data-variant")).toBe("inbox");
    expect(group.className).toContain("bg-surface");
    expect(group.className).not.toContain("bg-surface-2");
    expect(beta.className).toContain("text-footnote");
    expect(beta.className).toContain("data-[state=checked]:border-border");
    expect(beta.className).not.toContain("flex-1");
  });

  it("underline variant: no box or background, active item gets a bottom line (36.0f)", () => {
    render(<SegmentedControl label="Mode" variant="underline" value="b" options={OPTIONS} onChange={() => {}} />);
    const group = screen.getByRole("radiogroup", { name: "Mode" });
    const beta = screen.getByRole("radio", { name: "Beta" });
    expect(group.className).toContain("border-b");
    expect(group.className).not.toMatch(/(^| )bg-/);
    expect(beta.className).toContain("flex-1");
    expect(beta.className).toContain("data-[state=checked]:after:bg-foreground");
    expect(beta.className).not.toContain("data-[state=checked]:bg-");
  });

  it("varian default: label tampil penuh satu baris, tidak dipotong (11.2d)", () => {
    render(<SegmentedControl label="Mode" value="a" options={[{ value: "a", label: "A very long segment label" }]} onChange={() => {}} />);
    const item = screen.getByRole("radio", { name: "A very long segment label" });
    expect(item.className).not.toContain("truncate");
    expect(item.className).toContain("whitespace-nowrap");
    expect(item.className).toContain("shrink-0");
  });
});
