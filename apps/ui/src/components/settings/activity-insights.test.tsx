// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActivityInsightsPage, ActivityInsightsRow } from "@/components/settings/activity-insights";
import { consumeActivityWindowRequest } from "@/lib/activity-window";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption } from "@/test/pick-option";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const results = (chat: number, waiting = 0) =>
  ["chat", "scheduled", "background", "subagent", "workflow", "coding"].map((kind) => ({ kind, done: kind === "chat" ? chat : kind === "scheduled" ? 4 : 0, stopped: 0, failed: kind === "scheduled" ? 1 : 0, waiting: kind === "chat" ? waiting : 0 }));

const DATA = {
  days: 30,
  from: "2026-12-01",
  to: "2026-12-30",
  log_days: 90,
  messages_sent: 12,
  active_days: 2,
  daily: [{ day: "2026-12-01", count: 0 }, { day: "2026-12-29", count: 5 }, { day: "2026-12-30", count: 7 }],
  hours: [0, 0, 12, 0, 0, 0],
  sources: [{ channel: "desktop", count: 9 }, { channel: "telegram", count: 3 }],
  bots: [
    { bot_id: "a", name: "Researcher", state: "archived", team_id: "study", team_name: "Study", messages: 8, runs: 5, failed: 1, waiting: 1 },
    { bot_id: "gone", name: null, state: "deleted", team_id: "study", team_name: "Study", messages: 1, runs: 0, failed: 0, waiting: 0 },
    { bot_id: null, name: null, state: "none", team_id: "umum", team_name: "General", messages: 3, runs: 0, failed: 0, waiting: 0 },
  ],
  results: results(10, 1),
  waiting_now: 1,
};
const EMPTY = { ...DATA, messages_sent: 0, active_days: 0, daily: [], hours: [0, 0, 0, 0, 0, 0], sources: [], bots: [], results: results(0).map((row) => ({ ...row, done: 0, failed: 0 })), waiting_now: 0 };

describe("Activity insights", () => {
  it("row summarizes 30 days and opens the page", async () => {
    stubBackend({ "GET /api/usage/activity": DATA });
    const { router } = renderWithApp(<ActivityInsightsRow />, "/settings?section=usage");
    fireEvent.click(await screen.findByRole("button", { name: /Activity insights.*12 messages · active 2 of 30 days · 1 waiting/ }));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ section: "usage", page: "activity" }));
  });

  it("shows numbers, text equivalents, bot states and groups by Team", async () => {
    stubBackend({ "GET /api/usage/activity": DATA });
    renderWithApp(<ActivityInsightsPage />);
    expect(await screen.findByText("1 failed")).toBeTruthy();
    expect(screen.getByRole("img", { name: /Messages per day\. Highest 7/ })).toBeTruthy();
    expect(within(screen.getByRole("table", { name: "Messages per day" })).getByText("Dec 30")).toBeTruthy();
    const byBot = screen.getByRole("table", { name: "Activity by Bot" });
    expect(within(byBot).getByText("Researcher (archived)")).toBeTruthy();
    expect(within(byBot).getByText("Deleted Bot")).toBeTruthy();
    expect(within(byBot).getByText("Works (no Bot)")).toBeTruthy();
    pickOption("Group by", "By Team");
    const byTeam = screen.getByRole("table", { name: "Activity by Team" });
    expect(within(byTeam).getByRole("row", { name: "Study 9 5 1 1" })).toBeTruthy();
    expect(screen.getByText(/Run records are kept for 90 days/)).toBeTruthy();
  });

  it("counts only automated failures under Automated runs", async () => {
    const chatFailed = DATA.results.map((row) => (row.kind === "chat" ? { ...row, failed: 6 } : row));
    stubBackend({ "GET /api/usage/activity": { ...DATA, results: chatFailed } });
    renderWithApp(<ActivityInsightsPage />);
    expect(await screen.findByText("1 failed")).toBeTruthy();
  });

  it("says None failed when no automated run failed", async () => {
    stubBackend({ "GET /api/usage/activity": { ...DATA, results: results(10, 1).map((row) => ({ ...row, failed: row.kind === "chat" ? 2 : 0 })) } });
    renderWithApp(<ActivityInsightsPage />);
    expect(await screen.findByText("None failed")).toBeTruthy();
  });

  it("asks for the Activity window from Waiting for you now", async () => {
    stubBackend({ "GET /api/usage/activity": DATA });
    const { router } = renderWithApp(<ActivityInsightsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Open Activity" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/chat"));
    expect(consumeActivityWindowRequest()).toBe(true);
  });

  it("says when run records are kept for less than the period", async () => {
    stubBackend({ "GET /api/usage/activity": { ...DATA, days: 90, log_days: 31 } });
    renderWithApp(<ActivityInsightsPage />);
    expect(await screen.findByText(/run counts cover only the last 31 days/)).toBeTruthy();
  });

  it("has an empty state", async () => {
    stubBackend({ "GET /api/usage/activity": EMPTY });
    renderWithApp(<ActivityInsightsPage />);
    expect(await screen.findByText(/No activity in this period yet/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows the error with a retry", async () => {
    stubBackend({});
    renderWithApp(<ActivityInsightsPage />);
    expect(await screen.findByRole("button", { name: /retry|try again/i })).toBeTruthy();
  });
});
