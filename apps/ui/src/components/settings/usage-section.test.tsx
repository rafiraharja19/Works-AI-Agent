// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { setDeveloperMode } from "@/components/settings/diagnostics-section";
import { UsageSection } from "@/components/settings/usage-section";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption } from "@/test/pick-option";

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
    expect(screen.getByText("$0.02", { selector: "dd" })).toBeTruthy(); // 2 desimal (S-09)
    expect(screen.getByText("Some models have no price")).toBeTruthy();
    const table = screen.getByRole("table", { name: "Usage by day and model" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(3); // header + 2
    expect(within(rows[1]!).getByText("claude-x")).toBeTruthy();
    expect(within(rows[1]!).getByText("$0.02")).toBeTruthy();
    expect(within(rows[2]!).getByText("No price")).toBeTruthy();
    expect(screen.getByText(/of 20 calls used today/)).toBeTruthy();
    // 30.5b: logo di tabel harian dan di ringkasan per model
    expect(document.querySelectorAll('[data-provider-logo="anthropic"]')).toHaveLength(2);
    expect(document.querySelectorAll('[data-provider-logo="gemini"]')).toHaveLength(2);
  });

  it("14c-3: segmen By tool memuat Tool, Calls, Tokens, Cost dengan nama ramah dan '(no tool)'", async () => {
    stubBackend({
      "GET /api/usage": DATA,
      "GET /api/usage/tools": {
        days: 7,
        rows: [
          { tool: "web_search", calls: 3, input_tokens: 3000, output_tokens: 300, cost_usd: 0.012, unpriced: 0 },
          { tool: "run_shell,read_file", calls: 1, input_tokens: 100, output_tokens: 20, cost_usd: 0, unpriced: 1 },
          { tool: null, calls: 5, input_tokens: 500, output_tokens: 100, cost_usd: 0.001, unpriced: 0 },
        ],
      },
    });
    renderWithApp(<UsageSection />);
    await screen.findByText("6,000");
    pickOption("Group by", "By tool");
    const table = await screen.findByRole("table", { name: "Usage by tool" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(within(rows[1]!).getByText("Search the web")).toBeTruthy();
    expect(within(rows[1]!).getByText("3,300")).toBeTruthy();
    expect(within(rows[2]!).getByText("Run a command, Read a file")).toBeTruthy();
    expect(within(rows[2]!).getByText("No price")).toBeTruthy();
    expect(within(rows[3]!).getByText("(no tool)")).toBeTruthy();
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
    expect(screen.queryByRole("radiogroup")).toBeNull();
    pickOption("Period", "30 days");
    await waitFor(() => expect(calls.filter((call) => call.key === "GET /api/usage")).toHaveLength(3)); // bulan berjalan + 7 hari + 30 hari
  });

  it("shows This month, Budget and By model cards and saves the budget", async () => {
    let budget = { max_tokens_per_task: 50000, max_usd_per_month: 0.02 as number | null };
    const status = () => {
      const limit = budget.max_usd_per_month || null;
      return limit === null
        ? { month: "2026-10", spent_usd: 0.024, limit_usd: null, pct: null, state: "none" }
        : { month: "2026-10", spent_usd: 0.024, limit_usd: limit, pct: Math.floor((0.024 / limit) * 100), state: 0.024 >= limit ? "over" : "under" };
    };
    const calls = stubBackend({
      "GET /api/usage": DATA,
      "GET /api/settings/budget/status": status,
      "GET /api/settings/budget": () => budget,
      "PUT /api/settings/budget": (init?: RequestInit) => {
        budget = { ...budget, ...JSON.parse(String(init?.body)) };
        return budget;
      },
    });
    renderWithApp(<UsageSection />);
    expect(await screen.findByText("$0.02 of $0.02")).toBeTruthy(); // lewat batas, tetap tampil
    expect(screen.getByRole("progressbar", { name: "Spent this month" }).getAttribute("aria-valuenow")).toBe("100");
    expect(screen.getByText(/Monthly budget reached\. Schedules, proactive checks, starts from other apps, and background tasks wait/)).toBeTruthy();
    expect(screen.getByText("At the limit, automatic tasks wait and chat keeps working. You are told at 80% and at 100%.")).toBeTruthy();
    expect(screen.queryByText(/moved here/)).toBeNull();
    expect(screen.queryByText(/not enforced yet|does not stop anything/)).toBeNull();
    expect(screen.getByText("4 requests · $0.02")).toBeTruthy();
    expect(screen.getByText("2 requests · No price")).toBeTruthy();
    const perMonth = screen.getByRole("textbox", { name: "Per month" });
    fireEvent.change(perMonth, { target: { value: "" } });
    fireEvent.click(within(perMonth.closest("form")!).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/settings/budget")?.body).toEqual({ max_usd_per_month: null }));
    expect(await screen.findByText("$0.02", { selector: "span.tabular-nums" })).toBeTruthy(); // tanpa batas: tanpa "of" dan tanpa bar
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("rejects an invalid per-task budget", async () => {
    stubBackend({ "GET /api/usage": DATA, "GET /api/settings/budget": { max_tokens_per_task: 0, max_usd_per_month: null } });
    renderWithApp(<UsageSection />);
    const perTask = await screen.findByRole("textbox", { name: "Per task" });
    fireEvent.change(perTask, { target: { value: "-5" } });
    expect((within(perTask.closest("form")!).getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("22.6-d: batas belanja di pane Usage", () => {
  it("80%: peringatan kuning dan bar; di bawah batas tanpa peringatan", async () => {
    stubBackend({
      "GET /api/usage": DATA,
      "GET /api/settings/budget": { max_tokens_per_task: 0, max_usd_per_month: 30 },
      "GET /api/settings/budget/status": { month: "2026-10", spent_usd: 24.6, limit_usd: 30, pct: 82, state: "near" },
    });
    renderWithApp(<UsageSection />);
    expect(await screen.findByText("$24.60 of $30.00")).toBeTruthy();
    expect(screen.getByText("82% of the monthly budget is used.")).toBeTruthy();
    expect(screen.queryByText(/Monthly budget reached/)).toBeNull();
  });

  it("biaya: 2 desimal, 4 hanya di bawah $0.01", async () => {
    stubBackend({
      "GET /api/usage": { ...DATA, totals: { ...DATA.totals, cost_usd: 0.004 } },
      "GET /api/settings/budget/status": { month: "2026-10", spent_usd: 0.004, limit_usd: null, pct: null, state: "none" },
    });
    renderWithApp(<UsageSection />);
    expect(await screen.findByText("$0.0040", { selector: "dd" })).toBeTruthy();
  });

  it("kartu kompresi hanya di Developer mode (S-08)", async () => {
    const compression = { mode: "shadow", verdict: "small", totals: { saved_tokens: 0, saved_pct_of_tool_results: 0, saved_pct_of_input: 0, observed_tokens: 0, input_tokens: 0, calls: 0, capped_tokens: 0, lossless_saved_tokens: 0 }, tools: [] };
    stubBackend({ "GET /api/usage": { ...DATA, compression }, "GET /api/settings/budget/status": { month: "2026-10", spent_usd: 0, limit_usd: null, pct: null, state: "none" } });
    window.localStorage.removeItem("works.developerMode");
    const { unmount } = renderWithApp(<UsageSection />);
    await screen.findByText("6,000");
    expect(screen.queryByText("Tool result compression (preview)")).toBeNull();
    unmount();
    setDeveloperMode(true);
    renderWithApp(<UsageSection />);
    expect(await screen.findByText("Tool result compression (preview)")).toBeTruthy();
    setDeveloperMode(false);
  });
});

describe("Usage friendly names (L3.3)", () => {
  it("shows the provider name with the id only in the tooltip, and falls back to the id", async () => {
    stubBackend({ "GET /api/usage": DATA, "GET /api/providers": { providers: [{ id: "anthropic", name: "Anthropic Claude", kind: "anthropic", base_url: "", enabled: true, keys: [] }] } });
    renderWithApp(<UsageSection />);
    const table = await screen.findByRole("table", { name: "Usage by day and model" });
    const friendly = await within(table).findByText("Anthropic Claude");
    expect(friendly.getAttribute("title")).toBe("anthropic");
    expect(within(table).queryByText("anthropic")).toBeNull();
    expect(within(table).getByText("gemini")).toBeTruthy(); // tak dikenal: id
  });
});
