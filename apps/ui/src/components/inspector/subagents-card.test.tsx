// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SubagentsCard, formatElapsed, stepsOf } from "@/components/inspector/subagents-card";
import { setHighlightedSubagent } from "@/lib/subagent-highlight";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  setHighlightedSubagent(null);
});

const run = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  conversation_id: "c1",
  parent_task_id: null,
  profile_id: "p-res",
  profile_name: "Researcher",
  instruction: "Cari harga GPU",
  model: null,
  status: "running",
  tools: [],
  result_text: null,
  error: null,
  created_at: new Date(Date.now() - 5000).toISOString(),
  finished_at: null,
  ...extra,
});
const profiles = { profiles: [{ id: "p-res", name: "Researcher", icon: "search", tint: "blue", max_steps: 6 }, { id: "p-wri", name: "Writer", icon: "pen-line", tint: "green", max_steps: 4 }] };
const ev = (seq: number, id: string, status: string, summary: string) => ({ seq, id, status, summary, created_at: "" });

describe("helper subagen", () => {
  it("menggabungkan frame dengan id sama (yang terbaru menang)", () => {
    const steps = stepsOf([ev(1, "a", "running", "Searching"), ev(2, "b", "running", "Reading"), ev(3, "a", "ok", "Searched")]);
    expect(steps.map((s) => s.summary)).toEqual(["Searched", "Reading"]);
  });
  it("memformat durasi", () => {
    expect(formatElapsed({ created_at: "2026-01-01T00:00:00Z", finished_at: "2026-01-01T00:00:45Z" }, 0)).toBe("45s");
    expect(formatElapsed({ created_at: "2026-01-01T00:00:00Z", finished_at: "2026-01-01T00:02:05Z" }, 0)).toBe("2m 5s");
  });
});

describe("SubagentsCard (14b 6.6)", () => {
  it("run berjalan: kartu per peran, langkah, log, dan tombol stop memanggil API", async () => {
    const calls = stubBackend({
      "GET /api/subagents/runs": { runs: [run("r1"), run("r9", { conversation_id: "lain" })] },
      "GET /api/subagents/profiles": profiles,
      "GET /api/subagents/runs/r1/events": { events: [ev(1, "a", "ok", "Searched aws"), ev(2, "b", "running", "Reading page")] },
      "POST /api/subagents/runs/r1/stop": { stopping: true },
    });
    renderWithApp(<SubagentsCard conversationId="c1" pending />, "/chat");
    expect(await screen.findByText(/Running · \d+s/)).toBeTruthy();
    expect(screen.getAllByRole("region", { name: "Researcher" })).toHaveLength(1);
    expect(await screen.findByText("Searched aws")).toBeTruthy();
    expect(screen.getByText("Reading page")).toBeTruthy();
    expect((await screen.findByText("Step 2 of 6")).getAttribute("data-subagent-steps")).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Stop Researcher" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/subagents/runs/r1/stop")).toBe(true));
  });

  it("run waiting (11.1l): 'Waiting for researcher', Stop tetap ada dan memanggil API, tetap kartu aktif", async () => {
    const calls = stubBackend({
      "GET /api/subagents/runs": {
        runs: [run("r1"), run("r2", { status: "waiting", profile_id: "p-wri", profile_name: "Writer", waiting_for_run_id: "r1", waiting_for_profile: "Researcher" })],
      },
      "GET /api/subagents/profiles": profiles,
      "GET /api/subagents/runs/r1/events": { events: [] },
      "GET /api/subagents/runs/r2/events": { events: [] },
      "POST /api/subagents/runs/r2/stop": { stopping: true },
    });
    renderWithApp(<SubagentsCard conversationId="c1" pending={false} />, "/chat");
    expect(await screen.findByText(/Waiting for researcher · \d+s/)).toBeTruthy();
    expect(screen.getByRole("region", { name: "Writer" }).getAttribute("data-status")).toBe("waiting");
    expect(screen.queryByText(/\d+ finished/)).toBeNull(); // waiting bukan "finished"
    fireEvent.click(screen.getByRole("button", { name: "Stop Writer" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /api/subagents/runs/r2/stop")).toBe(true));
  });

  it("run waiting tanpa nama profil sumber memakai label umum; dependency_failed dijelaskan", async () => {
    stubBackend({
      "GET /api/subagents/runs": { runs: [run("r1", { status: "waiting" }), run("r2", { status: "failed", error: "dependency_failed", finished_at: new Date().toISOString() })] },
      "GET /api/subagents/profiles": profiles,
      "GET /api/subagents/runs/r1/events": { events: [] },
      "GET /api/subagents/runs/r2/events": { events: [] },
    });
    renderWithApp(<SubagentsCard conversationId="c1" pending={false} />, "/chat");
    expect(await screen.findByText(/^Waiting · \d+s/)).toBeTruthy();
  });

  it("log bertambah saat polling berikutnya; baris baru beranimasi, baris lama tidak", async () => {
    let events = [ev(1, "a", "ok", "Satu")];
    stubBackend({ "GET /api/subagents/runs": { runs: [run("r1")] }, "GET /api/subagents/profiles": profiles, "GET /api/subagents/runs/r1/events": () => ({ events }) });
    const { client } = renderWithApp(<SubagentsCard conversationId="c1" pending />, "/chat");
    await screen.findByText("Satu");
    expect(screen.getByText("Satu").className).not.toContain("animate-subagent-line");
    events = [...events, ev(2, "b", "running", "Dua")];
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["subagent-events", "r1"] });
    });
    expect((await screen.findByText("Dua")).className).toContain("animate-subagent-line");
    expect(screen.getByText("Satu").className).not.toContain("animate-subagent-line");
  });

  it("run selesai masuk grup 'N finished'; barisnya membuka kartu lagi", async () => {
    stubBackend({
      "GET /api/subagents/runs": { runs: [run("r1", { status: "completed", finished_at: new Date().toISOString() }), run("r2", { status: "cancelled", profile_id: "p-wri", profile_name: "Writer", finished_at: new Date().toISOString() })] },
      "GET /api/subagents/profiles": profiles,
      "GET /api/subagents/runs/r1/events": { events: [ev(1, "a", "ok", "Selesai")] },
    });
    renderWithApp(<SubagentsCard conversationId="c1" pending={false} />, "/chat");
    expect(await screen.findByText("2 finished")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Stop/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Subagents/ }));
    expect(screen.getByText("Stopped")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show Researcher" }));
    expect(await screen.findByText("Selesai")).toBeTruthy();
  });

  it("sorotan dari baris Agent di chat menyorot kartu (border accent) lalu hilang", async () => {
    stubBackend({ "GET /api/subagents/runs": { runs: [run("r1")] }, "GET /api/subagents/profiles": profiles, "GET /api/subagents/runs/r1/events": { events: [] } });
    renderWithApp(<SubagentsCard conversationId="c1" pending />, "/chat");
    const card = await screen.findByRole("region", { name: "Researcher" });
    expect(card.hasAttribute("data-active")).toBe(false);
    act(() => setHighlightedSubagent("r1"));
    expect(card.hasAttribute("data-active")).toBe(true);
    act(() => setHighlightedSubagent(null));
    expect(card.hasAttribute("data-active")).toBe(false);
  });

  it("tersembunyi tanpa run di percakapan ini", async () => {
    stubBackend({ "GET /api/subagents/runs": { runs: [run("r9", { conversation_id: "lain" })] }, "GET /api/subagents/profiles": profiles });
    const { container } = renderWithApp(<SubagentsCard conversationId="c1" pending={false} />, "/chat");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container.querySelector("[data-subagents]")).toBeNull();
  });
});
