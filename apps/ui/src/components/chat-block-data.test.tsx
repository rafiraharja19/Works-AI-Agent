// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ChatArtifactTable } from "@/components/chat-artifact-table";
import { ChatArtifactRecipe } from "@/components/chat-artifact-recipe";
import { ChatArtifactChart } from "@/components/chat-artifact-chart";
import { renderWithApp } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

const rows = (n: number) => Array.from({ length: n }, (_, i) => [`item-${i}`, String(i)]);

describe("table folding (K5)", () => {
  it("shows 12 rows and a Show more button for longer tables, then all", async () => {
    const { container } = renderWithApp(
      <ChatArtifactTable artifact={{ title: "T", columns: ["a", "b"], rows: rows(30) }} />,
    );
    const more = await screen.findByRole("button", { name: "Show 18 more rows" });
    expect(container.querySelectorAll("tbody tr").length).toBe(12);
    fireEvent.click(more);
    expect(container.querySelectorAll("tbody tr").length).toBe(30);
    expect(screen.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("does not fold short tables and uses the 13px callout size", async () => {
    const { container } = renderWithApp(
      <ChatArtifactTable artifact={{ title: "T", columns: ["a", "b"], rows: rows(12) }} />,
    );
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: /more rows/ })).toBeNull();
    expect(container.querySelector("table")?.className).toContain("text-callout");
  });
});

describe("recipe folding", () => {
  it("folds long recipes and uses sentence-case section labels", async () => {
    const { container } = renderWithApp(
      <ChatArtifactRecipe
        artifact={{
          ingredients: Array.from({ length: 12 }, (_, i) => ({ name: `ing-${i}` })),
          steps: Array.from({ length: 3 }, (_, i) => ({ title: `s${i}`, content: "c" })),
        }}
      />,
    );
    await screen.findByRole("button", { name: "Show more" });
    expect(container.querySelectorAll("ul li").length).toBe(8);
    expect(container.innerHTML).not.toContain("uppercase");
    expect(container.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it("25b.3: nama dan takaran terpisah, langkah bernomor '1.', catatan tetap tampil", async () => {
    const { container } = renderWithApp(
      <ChatArtifactRecipe
        artifact={{ ingredients: [{ name: "Milk", amount: "150 ml" }, { name: "Ice" }], steps: [{ title: "Brew", content: "Wait." }], notes: "Coarse grounds." }}
      />,
    );
    expect(await screen.findByText("Milk")).toBeTruthy();
    expect(screen.getByText("150 ml").className).toContain("font-mono");
    expect(container.querySelectorAll('[data-recipe="amount"]')).toHaveLength(1);
    expect(screen.getByText("1.")).toBeTruthy();
    expect(screen.getByText("Coarse grounds.").className).toContain("bg-status-info-bg");
  });
});

describe("chart legend folding", () => {
  it("replaces the Recharts legend with a folded toggle list above 8 series", async () => {
    const series = Array.from({ length: 10 }, (_, i) => ({ name: `S${i}`, values: ["1", "2"] }));
    renderWithApp(<ChatArtifactChart artifact={{ chart_kind: "line", categories: ["a", "b"], series }} />);
    const more = await screen.findByRole("button", { name: "Show more" });
    expect(screen.getAllByRole("button", { pressed: true }).length).toBe(8);
    fireEvent.click(more);
    expect(screen.getAllByRole("button", { pressed: true }).length).toBe(10);
  });
});
