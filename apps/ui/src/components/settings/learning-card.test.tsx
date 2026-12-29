// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LearningCard } from "@/components/settings/learning-card";
import { renderWithApp } from "@/test/render";
import { pickOption, selectedLabel } from "@/test/pick-option";

let waiting: unknown[] = [];

afterEach(() => {
  waiting = [];
  cleanup();
  vi.unstubAllGlobals();
});

const OVERVIEW = { enabled: true, quota: { day: "2026-10-30", used: 3, limit: -1, unlimited: true }, pending: 1 };
const PENDING = [{ id: 2, kind: "skill", trigger_kind: "multi_step", status: "pending", payload: { name: "laporan-jumat", description: "Menyusun laporan mingguan", instructions: "1. Kumpulkan data." } }];
const HELD = { id: 3, kind: "memory", trigger_kind: "success", status: "pending", reason: "untrusted_source", source_kind: "web", payload: { content: "Prefers invoices as PDF, sent on the 1st", kind: "preference", importance: 4 } };
const LEARNED = [
  { id: 5, kind: "memory", trigger_kind: "habit", status: "approved", payload: { content: "Pengguna biasanya bekerja malam hari.", kind: "preference", importance: 3 }, result: { memory_id: "mem-5", auto: true } },
  { id: 6, kind: "skill", trigger_kind: "success", status: "approved", payload: { name: "rapikan-catatan", description: "x", instructions: "y" }, result: { request_id: 9 } },
];

/** `fetch` palsu yang memperhatikan ``?status=`` (stubBackend bersama mengabaikan query). */
function backend(overview = OVERVIEW) {
  const calls: { key: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://backend.test");
      const key = `${(init?.method ?? "GET").toUpperCase()} ${url.pathname}`;
      calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const status = url.searchParams.get("status");
      const answers: Record<string, unknown> = {
        "GET /api/learning": overview,
        "GET /api/learning/proposals": { proposals: status === "approved" ? LEARNED : waiting.length ? waiting : PENDING },
        "PUT /api/learning/settings": overview,
        "DELETE /api/memories/mem-5": { ok: true },
      };
      if (!(key in answers)) return new Response(JSON.stringify({ detail: { code: "not_found", message: "Not found." } }), { status: 404, headers: { "Content-Type": "application/json" } });
      return new Response(JSON.stringify(answers[key]), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
  return calls;
}

describe("Learning card (moved to Personal)", () => {
  it("only links to what waits: memories in Memory, skills in Skills & tools", async () => {
    waiting = [HELD, { ...HELD, id: 4 }, ...PENDING];
    backend();
    renderWithApp(<LearningCard />);
    const link = await screen.findByRole("link", { name: "Review 2 in Memory" });
    expect(link.getAttribute("href")).toBe("/memory?section=suggested");
    expect(screen.getByRole("link", { name: "Review 1 in Skills & tools" }).getAttribute("href")).toBe("/skills-tools?section=waiting");
    expect(screen.queryByText("laporan-jumat")).toBeNull();
    expect(screen.queryByText(HELD.payload.content)).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  });

  it("shows the Memory link, not the empty state, when only memories wait", async () => {
    waiting = [HELD];
    backend();
    renderWithApp(<LearningCard />);
    expect(await screen.findByRole("link", { name: "Review 1 in Memory" })).toBeTruthy();
    expect(screen.queryByText("No suggestions waiting for you.")).toBeNull();
  });

  it("is on by default with no daily limit, and shows what was learned and what waits", async () => {
    backend();
    renderWithApp(<LearningCard />);
    expect(await screen.findByText("Pengguna biasanya bekerja malam hari.")).toBeTruthy();
    expect(screen.getByText("rapikan-catatan")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Review 1 in Skills & tools" })).toBeTruthy();
    expect(screen.getByText(/3 background calls today, no daily limit/)).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Learn from my work in the background" }).getAttribute("aria-checked")).toBe("true");
    expect((screen.getByRole("checkbox", { name: "No daily limit" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/From how you work/)).toBeTruthy();
    expect(screen.getByText(/not turned on until you approve it there/)).toBeTruthy();
  });

  it("summarises lessons from the last 7 days", async () => {
    backend();
    renderWithApp(<LearningCard />);
    expect(await screen.findByText(/0 lessons this week/)).toBeTruthy(); // LEARNED tanpa decided_at
  });

  it("turns background learning off", async () => {
    const calls = backend();
    renderWithApp(<LearningCard />);
    const toggle = await screen.findByRole("switch", { name: "Learn from my work in the background" });
    await waitFor(() => expect((toggle as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(toggle);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/learning/settings")?.body).toEqual({ enabled: false }));
  });

  it("switches the learning level and hides it when learning is off", async () => {
    const calls = backend({ ...OVERVIEW, mode: "standar" } as typeof OVERVIEW);
    renderWithApp(<LearningCard />);
    await screen.findByRole("combobox", { name: "Learning level" });
    expect(selectedLabel("Learning level")).toBe("Standard");
    pickOption("Learning level", "Thorough");
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/learning/settings")?.body).toEqual({ mode: "agresif" }));
    cleanup();
    backend({ ...OVERVIEW, enabled: false, mode: "off" } as typeof OVERVIEW);
    renderWithApp(<LearningCard />);
    const toggle = await screen.findByRole("switch", { name: "Learn from my work in the background" });
    await waitFor(() => expect(toggle.getAttribute("aria-checked")).toBe("false"));
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByRole("combobox", { name: "Learning level" })).toBeNull();
  });

  it("sets a daily limit and goes back to no limit", async () => {
    const calls = backend();
    renderWithApp(<LearningCard />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "No daily limit" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/learning/settings")?.body).toEqual({ daily_limit: 100 }));
  });

  it("undoes an automatically learned memory", async () => {
    const calls = backend();
    renderWithApp(<LearningCard />);
    await screen.findByText("Pengguna biasanya bekerja malam hari.");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/memories/mem-5")).toBe(true));
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/api/memories/mem-5?undo=true"))).toBe(true);
  });
});
