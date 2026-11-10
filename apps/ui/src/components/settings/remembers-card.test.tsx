// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RemembersCard } from "@/components/settings/remembers-card";
import { renderWithApp } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const MEMS = [
  { id: "m1", kind: "preference", content: "Pakai tabel untuk perbandingan", importance: 3, source: "agent", use_count: 0, created_at: "2026-10-24T01:00:00+00:00", last_used_at: null },
  { id: "m2", kind: "preference", content: "Jawab singkat", importance: 3, source: "user", use_count: 0, created_at: "2026-10-21T01:00:00+00:00", last_used_at: null },
];

function backend() {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://backend.test");
      calls.push(`${(init?.method ?? "GET").toUpperCase()} ${url.pathname}`);
      return new Response(JSON.stringify(url.pathname === "/api/memories" ? { memories: MEMS, total: 2 } : { ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
  return calls;
}

describe("RemembersCard", () => {
  it("Forget then Undo restores the row and sends no DELETE", async () => {
    const calls = backend();
    renderWithApp(<RemembersCard />);
    expect(await screen.findByText("2 preferences")).toBeTruthy();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByLabelText("Forget: Jawab singkat"));
    expect(screen.queryByText("Jawab singkat")).toBeNull();
    expect(screen.getByText("1 preference")).toBeTruthy();
    fireEvent.click(screen.getByText("Undo"));
    expect(screen.getByText("Jawab singkat")).toBeTruthy();
    await act(async () => void vi.advanceTimersByTime(6000));
    expect(calls.some((c) => c.startsWith("DELETE"))).toBe(false);
  });

  it("Forget without Undo deletes after 5 seconds", async () => {
    const calls = backend();
    renderWithApp(<RemembersCard />);
    await screen.findByText("2 preferences");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByLabelText("Forget: Jawab singkat"));
    await act(async () => void vi.advanceTimersByTime(4000));
    expect(calls).not.toContain("DELETE /api/memories/m2");
    await act(async () => void vi.advanceTimersByTime(1500));
    expect(calls).toContain("DELETE /api/memories/m2");
  });
});
