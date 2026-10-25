// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { UsageSection } from "@/components/settings/usage-section";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ROWS = [
  { day: "2026-10-25", provider_id: "anthropic", model_id: "claude-x", requests: 4, input_tokens: 4000, output_tokens: 800, cached_tokens: 2400, cache_write_tokens: 200, cost_usd: 0.024, priced: true, cache_hit_ratio: 0.6 },
  { day: "2026-10-25", provider_id: "gemini", model_id: "gemini-3.1-flash-lite", requests: 2, input_tokens: 2000, output_tokens: 400, cached_tokens: 0, cache_write_tokens: 0, cost_usd: null, priced: false, cache_hit_ratio: 0 },
];

const DATA = {
  days: 7,
  from: "2026-10-19",
  to: "2026-10-25",
  rows: ROWS,
  totals: { requests: 6, input_tokens: 6000, output_tokens: 1200, cached_tokens: 2400, cache_write_tokens: 200, cost_usd: 0.024, cost_complete: false, cache_hit_ratio: 0.4 },
  learning: { day: "2026-10-25", used: 3, limit: 20 },
};

describe("Usage pane", () => {
  it("shows the totals, the per-model rows and the background learning quota", async () => {
    stubBackend({ "GET /api/usage": DATA });
    renderWithApp(<UsageSection />);
    expect(await screen.findByText("6,000")).toBeTruthy(); // input tokens
    expect(screen.getByText("40%")).toBeTruthy(); // cache hit rate
    expect(screen.getByText("$0.0240", { selector: "dd" })).toBeTruthy();
    expect(screen.getByText("Some models have no price")).toBeTruthy();
    const table = screen.getByRole("table", { name: "Usage by day and model" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3); // header + 2
    expect(within(rows[1]!).getByText("claude-x")).toBeTruthy();
    expect(within(rows[1]!).getByText("$0.0240")).toBeTruthy();
    expect(within(rows[2]!).getByText("No price")).toBeTruthy();
    expect(screen.getByText(/of 20 calls used today/)).toBeTruthy();
  });

  it("shows an empty state when nothing was used", async () => {
    stubBackend({ "GET /api/usage": { ...DATA, rows: [], totals: { ...DATA.totals, requests: 0, input_tokens: 0, cost_usd: 0, cost_complete: true } } });
    renderWithApp(<UsageSection />);
    expect(await screen.findByText("No model calls in this period yet.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("reloads when another period is chosen", async () => {
    const calls = stubBackend({ "GET /api/usage": DATA });
    renderWithApp(<UsageSection />);
    await screen.findByText("6,000");
    fireEvent.click(screen.getByRole("radio", { name: "30 days" }));
    await waitFor(() => expect(calls.filter((call) => call.key === "GET /api/usage")).toHaveLength(2));
  });
});
