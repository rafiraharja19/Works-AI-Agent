// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { StyleDashboard, STYLE_DASHBOARD_STORAGE_KEY, setShowStyleDashboard } from "@/components/style-dashboard";
import type { AnswerLength, CodingRulesLevel, StyleUsageStats } from "@/lib/settings-api";
import { renderWithApp, stubBackend } from "@/test/render";

vi.mock("@/lib/chat-sse", () => ({ CHAT_API_BASE: "", getAuthHeaders: async () => ({ Authorization: "Bearer test" }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.HTMLElement.prototype.scrollIntoView ??= () => undefined;
});

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(STYLE_DASHBOARD_STORAGE_KEY);
});

function emptyStats(ratio: number | null = null): StyleUsageStats {
  const mkAnswer = () =>
    (["terse", "brief", "standard", "detailed"] as const).map((level) => ({
      level,
      turns: 0,
      output_tokens: 0,
      avg_output_tokens_per_turn: null,
      baseline_level: level === "terse" ? "brief" : null,
      estimated: false,
      estimated_saved_tokens: null,
      estimated_saved_usd: null,
    }));
  const mkCoding = () =>
    (["off", "lite", "full", "ultra"] as const).map((level) => ({
      level,
      turns: 0,
      output_tokens: 0,
      avg_output_tokens_per_turn: null,
      baseline_level: level === "off" ? null : "off",
      estimated: false,
      estimated_saved_tokens: null,
      estimated_saved_usd: null,
    }));
  return { terse_vs_brief_ratio: ratio, conversation: { answer: mkAnswer(), coding_rules: mkCoding() }, week: { answer: mkAnswer(), coding_rules: mkCoding() } };
}

function measuredStats(ratio: number | null): StyleUsageStats {
  const base = emptyStats(ratio);
  const terseChat = base.conversation!.answer.find((r) => r.level === "terse")!;
  Object.assign(terseChat, { turns: 3, output_tokens: 360, avg_output_tokens_per_turn: 120, estimated: ratio !== null, estimated_saved_tokens: ratio !== null ? 211 : null, estimated_saved_usd: ratio !== null ? 0.04 : null });
  const terseWeek = base.week.answer.find((r) => r.level === "terse")!;
  Object.assign(terseWeek, { turns: 10, output_tokens: 1340, avg_output_tokens_per_turn: 134, estimated: ratio !== null, estimated_saved_tokens: ratio !== null ? 787 : null, estimated_saved_usd: ratio !== null ? 0.15 : null });

  const offWeek = base.week.coding_rules.find((r) => r.level === "off")!;
  Object.assign(offWeek, { turns: 8, output_tokens: 5120, avg_output_tokens_per_turn: 640 });
  const fullChat = base.conversation!.coding_rules.find((r) => r.level === "full")!;
  Object.assign(fullChat, { turns: 2, output_tokens: 940, avg_output_tokens_per_turn: 470 });
  const fullWeek = base.week.coding_rules.find((r) => r.level === "full")!;
  Object.assign(fullWeek, { turns: 6, output_tokens: 2820, avg_output_tokens_per_turn: 470, estimated: true, estimated_saved_tokens: 1020, estimated_saved_usd: 0.1 });
  return base;
}

function setup({
  length = "standard",
  rules = "off",
  stats = emptyStats(),
  statsError = false,
  engine = null,
  onOpenSettings = vi.fn(),
}: {
  length?: AnswerLength;
  rules?: CodingRulesLevel;
  stats?: StyleUsageStats;
  statsError?: boolean;
  engine?: string | null;
  onOpenSettings?: () => void;
} = {}) {
  let currentLength = length;
  let currentRules = rules;
  let failStats = statsError;
  const calls = stubBackend({
    "GET /api/memory/preferences": () => ({
      enabled: true,
      preferences: [{ key: "response_length", label: "Answer length", value: currentLength, version: 1, source_conversation_id: null }],
      allowed_keys: ["response_length"],
    }),
    "PUT /api/memory/preferences/response_length": (init?: RequestInit) => {
      currentLength = JSON.parse(String(init?.body)).value;
      return { key: "response_length", value: currentLength, version: 2 };
    },
    "GET /api/ui-settings": () => ({ coding_rules: currentRules }),
    "PUT /api/ui-settings": (init?: RequestInit) => {
      currentRules = JSON.parse(String(init?.body)).coding_rules;
      return { coding_rules: currentRules };
    },
    "GET /api/usage/style": () => {
      if (failStats) throw new Error("server down");
      return stats;
    },
  });
  renderWithApp(<StyleDashboard conversationId="c1" onOpenSettings={onOpenSettings} engine={engine} />);
  return { calls, onOpenSettings, clearStatsError: () => { failStats = false; } };
}

describe("StyleDashboard (25.10)", () => {
  it("menampilkan chip level, membuka kartu melayang saat diklik, dan menutup dengan Esc", async () => {
    const { onOpenSettings } = setup();
    const chip = await screen.findByRole("button", { name: "Style: answers Standard, rules off" });
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(chip);
    const dialog = await screen.findByRole("dialog", { name: "Style dashboard" });
    expect(dialog).toBeTruthy();
    expect(chip.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Style dashboard" })).toBeNull());

    fireEvent.click(chip);
    await screen.findByRole("dialog", { name: "Style dashboard" });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Style dashboard" })).toBeNull());
  });

  it("mengubah Answer style dan Coding rules menulis pengaturan global yang sama dengan Settings", async () => {
    const { calls } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "Style: answers Standard, rules off" }));
    await screen.findByRole("dialog", { name: "Style dashboard" });

    fireEvent.click(screen.getByRole("radio", { name: "Terse" }));
    await waitFor(() => expect(calls.find((c) => c.key === "PUT /api/memory/preferences/response_length")?.body).toEqual({ value: "terse" }));

    fireEvent.click(screen.getByRole("radio", { name: "Full" }));
    await waitFor(() => expect(calls.find((c) => c.key === "PUT /api/ui-settings")?.body).toEqual({ coding_rules: "full" }));

    await screen.findByRole("button", { name: "Style: answers Terse, rules full" });
  });

  it("keadaan belum ada data menampilkan No data yet secara jujur", async () => {
    setup({ length: "standard", rules: "off", stats: emptyStats() });
    fireEvent.click(await screen.findByRole("button", { name: "Style: answers Standard, rules off" }));
    await screen.findByText("Numbers appear after the first answers in this chat.");
    expect(screen.getAllByText("No data yet").length).toBe(4);
  });

  it("perkiraan Terse null menampilkan keadaan belum diukur (tanpa angka karangan)", async () => {
    setup({ length: "terse", rules: "off", stats: measuredStats(null) });
    fireEvent.click(await screen.findByRole("button", { name: "Style: answers Terse, rules off" }));
    expect(await screen.findByText("120 tokens per turn")).toBeTruthy();
    expect(screen.getByText("134 tokens per turn")).toBeTruthy();
    expect(screen.getByText("No estimate yet")).toBeTruthy();
    expect(screen.getByText(/Terse has not been measured yet/)).toBeTruthy();
    expect(screen.queryByText(/fewer output tokens/)).toBeNull();
  });

  it("data terukur menampilkan persentase hemat, lencana Estimated, dan perkiraan biaya hemat", async () => {
    setup({ length: "terse", rules: "full", stats: measuredStats(0.37) });
    fireEvent.click(await screen.findByRole("button", { name: "Style: answers Terse, rules full" }));
    expect(await screen.findByText("37% fewer output tokens")).toBeTruthy();
    expect(screen.getByText("$0.15 in 7 days")).toBeTruthy();
    expect(screen.getByText("27% fewer output tokens")).toBeTruthy();
    expect(screen.getByText("$0.10 in 7 days")).toBeTruthy();
    expect(screen.getAllByText("Estimated").length).toBe(4);
  });

  it("mesin CLI tidak menampilkan biaya USD dan menampilkan keterangan jujur", async () => {
    setup({ length: "terse", rules: "full", stats: measuredStats(0.37), engine: "claude_code" });
    fireEvent.click(await screen.findByRole("button", { name: "Style: answers Terse, rules full" }));
    const notices = await screen.findAllByText("Not shown for Claude Code");
    expect(notices.length).toBe(2);
  });

  it("keadaan gagal memuat statistik menampilkan pesan galat dan tombol Retry", async () => {
    const { clearStatsError } = setup({ statsError: true });
    fireEvent.click(await screen.findByRole("button", { name: "Style: answers Standard, rules off" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toBeTruthy();
    clearStatsError();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Numbers appear after the first answers in this chat.");
  });

  it("menyembunyikan dashboard lewat setShowStyleDashboard(false) langsung menghilangkan chip", async () => {
    setup();
    await screen.findByRole("button", { name: "Style: answers Standard, rules off" });
    setShowStyleDashboard(false);
    await waitFor(() => expect(screen.queryByRole("button", { name: /Style:/ })).toBeNull());
    setShowStyleDashboard(true);
    await screen.findByRole("button", { name: "Style: answers Standard, rules off" });
  });
});
