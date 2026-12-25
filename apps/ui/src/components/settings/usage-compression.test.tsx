// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setDeveloperMode } from "@/components/settings/diagnostics-section";
import { UsageSection } from "@/components/settings/usage-section";
import type { CompressionSnapshot } from "@/lib/settings-api";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption, selectedLabel } from "@/test/pick-option";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => setDeveloperMode(true)); // kartu kompresi hanya di Developer mode (22.6-d, S-08)

afterEach(() => {
  setDeveloperMode(false);
  cleanup();
  vi.unstubAllGlobals();
});

const TOTALS = { requests: 6, input_tokens: 6000, output_tokens: 1200, cached_tokens: 2400, cache_write_tokens: 200, saved_tokens: 700, cost_usd: 0.024, cost_complete: true, cache_hit_ratio: 0.4 };
const ROWS = [{ day: "2026-10-25", provider_id: "gemini", model_id: "gemini-x", requests: 6, input_tokens: 6000, output_tokens: 1200, cached_tokens: 2400, cache_write_tokens: 200, saved_tokens: 700, cost_usd: 0.024, priced: true, cache_hit_ratio: 0.4 }];

function snapshot(compression: CompressionSnapshot) {
  return { days: 7, from: "2026-10-19", to: "2026-10-25", rows: ROWS, totals: TOTALS, learning: { day: "2026-10-25", used: 0, limit: 20 }, compression };
}

const OFF: CompressionSnapshot = { mode: "off", tools: [], totals: { calls: 0, observed_tokens: 0, saved_tokens: 0, saved_pct_of_tool_results: 0, saved_pct_of_input: 0, input_tokens: 0 }, verdict: "not_enough_data" };
const SHADOW: CompressionSnapshot = {
  mode: "shadow",
  tools: [
    { tool: "list_dir", calls: 12, observed_tokens: 9000, saved_tokens: 600, saved_pct: 6.7 },
    { tool: "docs__*", calls: 3, observed_tokens: 1000, saved_tokens: 100, saved_pct: 10 },
  ],
  totals: { calls: 15, observed_tokens: 10000, saved_tokens: 700, saved_pct_of_tool_results: 7, saved_pct_of_input: 11.67, input_tokens: 6000 },
  verdict: "small",
};

describe("Tool result compression card (15.10-b)", () => {
  it("is off by default and says how to start measuring", async () => {
    stubBackend({ "GET /api/usage": snapshot(OFF) });
    renderWithApp(<UsageSection />);
    expect(await screen.findByText("Tool result compression (preview)")).toBeTruthy();
    expect(screen.getByText(/Turn on “Measure only”/)).toBeTruthy();
    expect(selectedLabel("Compression preview")).toBe("Off");
    expect(screen.queryByText("Would save", { selector: "dt" })).toBeNull();
  });

  it("states plainly that it only measures and offers no way to turn compression on", async () => {
    stubBackend({ "GET /api/usage": snapshot(OFF) });
    renderWithApp(<UsageSection />);
    await screen.findByText("Tool result compression (preview)");
    expect(screen.getByText(/It only measures: what Works sees never changes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: "Compression preview" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Off", "Measure only"]);
  });

  it("shows the totals, the per-tool estimate, and the advice when the saving looks small", async () => {
    stubBackend({ "GET /api/usage": snapshot(SHADOW) });
    renderWithApp(<UsageSection />);
    expect(await screen.findByText("Would save", { selector: "dt" })).toBeTruthy();
    expect(screen.getByText("700 tokens")).toBeTruthy();
    expect(screen.getByText("7%")).toBeTruthy();
    expect(screen.getByText("11.67%")).toBeTruthy();
    expect(screen.getByText(/The saving looks small/)).toBeTruthy();
    const table = screen.getByRole("table", { name: "Estimated saving by tool" });
    expect(within(table).getByText("list_dir")).toBeTruthy();
    expect(within(table).getByText("docs__*")).toBeTruthy();
    expect(within(table).getByText("6.7%")).toBeTruthy();
  });

  it("says how much of the saving comes from cutting lists, which drops lines", async () => {
    const totals = { ...SHADOW.totals, capped_tokens: 500, lossless_saved_tokens: 200 };
    stubBackend({ "GET /api/usage": snapshot({ ...SHADOW, totals }) });
    renderWithApp(<UsageSection />);
    expect(await screen.findByText("estimate; 500 of it from cutting long lists")).toBeTruthy();
    expect(screen.getByText(/only 200 tokens come from changes that lose nothing/)).toBeTruthy();
  });

  it("explains each verdict without promising anything", async () => {
    for (const [verdict, text] of [["not_enough_data", /Not enough data yet/], ["worth_reviewing", /not available yet/]] as const) {
      stubBackend({ "GET /api/usage": snapshot({ ...SHADOW, verdict }) });
      renderWithApp(<UsageSection />);
      expect(await screen.findByText(text)).toBeTruthy();
      cleanup();
    }
  });

  it("sends only off or shadow when the mode is changed", async () => {
    const calls = stubBackend({ "GET /api/usage": snapshot(OFF), "PUT /api/usage/compression": { mode: "shadow" } });
    renderWithApp(<UsageSection />);
    await screen.findByRole("combobox", { name: "Compression preview" });
    pickOption("Compression preview", "Measure only");
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/usage/compression")?.body).toEqual({ mode: "shadow" }));
  });
});
