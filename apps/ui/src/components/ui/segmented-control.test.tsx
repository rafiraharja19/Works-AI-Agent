// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "@/components/ui/segmented-control";

const OPTIONS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gamma" },
] as const;

// Pemilih nilai = menu (works-design.md Lampiran A §11); satu-satunya segmen tersisa adalah filter kanal sidebar.
const SOURCES = import.meta.glob<string>(["/src/**/*.{ts,tsx}", "!/src/**/*.test.{ts,tsx}"], { query: "?raw", import: "default", eager: true });

afterEach(cleanup);

describe("SegmentedControl", () => {
  it("hanya diimpor sidebar-recents.tsx", () => {
    const users = Object.entries(SOURCES)
      .filter(([, code]) => /["'][^"']*\/segmented-control["']/.test(code))
      .map(([file]) => file);
    expect(users).toEqual(["/src/components/sidebar-recents.tsx"]);
  });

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

  it("tanpa kotak atau latar, pilihan aktif bergaris bawah (36.0f)", () => {
    render(<SegmentedControl label="Mode" value="b" options={OPTIONS} onChange={() => {}} />);
    const group = screen.getByRole("radiogroup", { name: "Mode" });
    const beta = screen.getByRole("radio", { name: "Beta" });
    expect(group.className).toContain("border-b");
    expect(group.className).not.toMatch(/(^| )bg-/);
    expect(beta.className).toContain("flex-1");
    expect(beta.className).toContain("data-[state=checked]:after:bg-foreground");
    expect(beta.className).not.toContain("data-[state=checked]:bg-");
  });
});
