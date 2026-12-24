// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryUpkeepCard } from "@/components/settings/memory-upkeep-card";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OVERVIEW = {
  enabled: true,
  last_run: { id: 4, started_at: "2026-10-25T01:00:00+00:00", manual: 0, stale_count: 2, archived_count: 1, promoted_count: 3, merges_proposed: 1, restored_at: null },
  counts: { active: 10, stale: 2, archived: 1 },
  pending_merges: 1,
};
const MERGES = { merges: [{ id: 7, keep_id: "a", drop_id: "b", similarity: 0.9, keep_text: "Suka laporan singkat tiap Jumat", drop_text: "Suka laporan singkat tiap hari Jumat", status: "pending" }] };

describe("Memory upkeep card", () => {
  it("shows the counts, the last run and the duplicate suggestions", async () => {
    stubBackend({ "GET /api/curator": OVERVIEW, "GET /api/curator/merges": MERGES });
    renderWithApp(<MemoryUpkeepCard />);
    expect(await screen.findByText("10 active · 2 stale · 1 archived")).toBeTruthy();
    expect(screen.getByText(/2 marked stale, 1 archived, 3 promoted/)).toBeTruthy();
    expect(screen.getByText("Suka laporan singkat tiap Jumat")).toBeTruthy();
    expect(screen.getByText("Suka laporan singkat tiap hari Jumat")).toBeTruthy();
  });

  it("runs now, undoes the last run and decides on a merge", async () => {
    const calls = stubBackend({
      "GET /api/curator": OVERVIEW,
      "GET /api/curator/merges": MERGES,
      "POST /api/curator/run": {},
      "POST /api/curator/runs/4/restore": {},
      "POST /api/curator/merges/7/approve": {},
    });
    renderWithApp(<MemoryUpkeepCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Run now" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/curator/run")).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: "Undo last run" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/curator/runs/4/restore")).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: "Merge" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/curator/merges/7/approve")).toBe(true));
  });

  it("turns the weekly upkeep off", async () => {
    const calls = stubBackend({ "GET /api/curator": OVERVIEW, "GET /api/curator/merges": { merges: [] }, "PUT /api/curator/settings": OVERVIEW });
    renderWithApp(<MemoryUpkeepCard />);
    fireEvent.click(await screen.findByRole("switch", { name: "Tidy memories weekly" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/curator/settings")?.body).toEqual({ enabled: false }));
  });

  it("disables undo once the last run was already undone", async () => {
    stubBackend({ "GET /api/curator": { ...OVERVIEW, last_run: { ...OVERVIEW.last_run, restored_at: "2026-10-25T02:00:00+00:00" } }, "GET /api/curator/merges": { merges: [] } });
    renderWithApp(<MemoryUpkeepCard />);
    expect((await screen.findByRole("button", { name: "Undo last run" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/\(undone\)/)).toBeTruthy();
  });
});
