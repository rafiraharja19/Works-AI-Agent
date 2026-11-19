// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActivityTab } from "@/components/tasks/activity-tab";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const item = (over: Record<string, unknown>) => ({
  source: "task", id: "t1", status: "done", reason: null, title: "Chat answer", summary: "", conversation_id: null,
  created_at: "2026-10-25T01:00:00+00:00", updated_at: "2026-10-25T01:00:00+00:00", unread: false, ...over,
});
const feed = (items: unknown[], extra: Record<string, unknown> = {}) => ({ items, total: items.length, waiting_count: 0, unread_count: 0, ...extra });

describe("Activity tab", () => {
  it("shows one list with the status label, reason, and summary of each item", async () => {
    stubBackend({
      "GET /api/activity": feed(
        [
          item({ source: "pending", id: "p1", status: "waiting", reason: "approval", title: "Deploy chat", summary: "Run git push?", conversation_id: "c1" }),
          item({ source: "background_run", id: "b1", status: "failed", reason: "restart", title: "Background: Report" }),
          item({ id: "t2", status: "done", title: "Chat answer", unread: true }),
        ],
        { waiting_count: 1, unread_count: 1 },
      ),
    });
    renderWithApp(<ActivityTab />);
    expect(await screen.findByText("Deploy chat")).toBeTruthy();
    expect(screen.getByText("Waiting for you")).toBeTruthy();
    expect(screen.getByText(/^Approval/)).toBeTruthy();
    expect(screen.queryByText(/Needs approval/)).toBeNull();
    expect(screen.getByText("Run git push?")).toBeTruthy();
    expect(screen.getByText(/Stopped by a restart/)).toBeTruthy();
    expect(screen.getByText("New")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open conversation" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Waiting (1)" })).toBeTruthy();
  });

  it("shows a friendly sentence for an approval, never the tool id", async () => {
    stubBackend({ "GET /api/activity": feed([item({ source: "pending", id: "p2", status: "waiting", reason: "approval", title: "Deploy chat", summary: "Approve run_shell: npm test" })], { waiting_count: 1 }) });
    renderWithApp(<ActivityTab />);
    expect(await screen.findByText("Run a command: npm test")).toBeTruthy();
    expect(document.body.textContent).not.toContain("run_shell");
  });

  it("filters by status and explains an empty filter", async () => {
    stubBackend({ "GET /api/activity": feed([item({ id: "t1", status: "done", title: "Finished one" }), item({ id: "t2", status: "failed", title: "Broken one" })]) });
    renderWithApp(<ActivityTab />);
    expect(await screen.findByText("Finished one")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Failed" }));
    expect(screen.queryByText("Finished one")).toBeNull();
    expect(screen.getByText("Broken one")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Running" }));
    expect(screen.getByText("Nothing here right now.")).toBeTruthy();
  });

  it("stops a running chat task and marks only readable unread items as read", async () => {
    const calls = stubBackend({
      "GET /api/activity": feed([item({ id: "run1", status: "running", title: "Chat answer" }), item({ id: "d1", status: "done", unread: true }), item({ source: "process", id: "pr1", status: "failed", unread: false })], { unread_count: 1 }),
      "POST /api/tasks/run1/stop": {},
      "POST /api/activity/read": { changed: 1 },
    });
    renderWithApp(<ActivityTab />);
    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/tasks/run1/stop")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Mark read" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/activity/read")?.body).toEqual({ items: [{ source: "task", id: "d1" }] }));
  });

  it("shows the empty state when nothing has run", async () => {
    stubBackend({ "GET /api/activity": feed([]) });
    renderWithApp(<ActivityTab />);
    expect(await screen.findByText("Nothing has run yet.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Mark read" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("lists subagent and coding agent runs and opens the code detail in a dialog", async () => {
    const calls = stubBackend({
      "GET /api/activity": feed([
        item({ source: "subagent_run", id: "s1", status: "running", title: "Subagent: Researcher", summary: "Find pricing pages" }),
        item({ source: "agent_run", id: "a1", status: "done", title: "Agent: claude · Refactor export", summary: "4 files changed" }),
      ]),
      "GET /api/agent-runs/a1/diff": { run: {}, files: ["a.py"], sensitive: [], blocked: [], stat: "", patch: "diff --git a/a.py b/a.py\n+print(1)\n", truncated: false, mergeable: true },
    });
    renderWithApp(<ActivityTab />);
    expect(await screen.findByText("Subagent: Researcher")).toBeTruthy();
    expect(screen.getByText("Find pricing pages")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Review changes" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Review changes" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(await screen.findByText("1 file changed")).toBeTruthy();
    expect(calls.some((call) => call.key === "GET /api/agent-runs/a1/diff")).toBe(true);
  });

  describe("type menu and search", () => {
    const pickType = async (name: string) => {
      fireEvent.pointerDown(screen.getByRole("button", { name: /^Type/ }), { button: 0, ctrlKey: false });
      fireEvent.click(await screen.findByRole("menuitemradio", { name }));
    };
    const mixed = () =>
      stubBackend({
        "GET /api/activity": feed([
          item({ id: "t1", title: "Refactor export" }),
          item({ source: "job_run", id: "j1", title: "Nightly backup" }),
          item({ source: "workflow_run", id: "w1", title: "Weekly report", status: "failed" }),
          item({ source: "subagent_run", id: "s1", title: "Research pricing" }),
          item({ source: "agent_run", id: "a1", title: "Codex refactor" }),
        ]),
      });
    it("has one chip row and a Type menu, not a second chip row", async () => {
      mixed();
      renderWithApp(<ActivityTab />);
      await screen.findByText("Refactor export");
      expect(screen.queryByRole("group", { name: "Activity category" })).toBeNull();
      expect(screen.getByRole("button", { name: "Type" })).toBeTruthy();
    });
    it("filters by type from the menu", async () => {
      mixed();
      renderWithApp(<ActivityTab />);
      expect(await screen.findByText("Refactor export")).toBeTruthy();
      await pickType("Jobs");
      expect(screen.getByText("Nightly backup")).toBeTruthy();
      expect(screen.getByText("Weekly report")).toBeTruthy();
      expect(screen.queryByText("Refactor export")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe("2 of 5");
    });
    it("searches by title and combines with a type and the status filter", async () => {
      mixed();
      renderWithApp(<ActivityTab />);
      await screen.findByText("Refactor export");
      fireEvent.change(screen.getByRole("searchbox", { name: "Search activity" }), { target: { value: "refactor" } });
      expect(screen.getByText("Codex refactor")).toBeTruthy();
      expect(screen.queryByText("Nightly backup")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe("2 of 5");
      await pickType("Coding agents");
      expect(screen.queryByText("Refactor export")).toBeNull();
      expect(screen.getByRole("status").textContent).toBe("1 of 5");
      fireEvent.click(screen.getByRole("button", { name: "Failed" }));
      expect(screen.getByText("No results")).toBeTruthy();
    });
    it("says No results when nothing matches the search", async () => {
      mixed();
      renderWithApp(<ActivityTab />);
      await screen.findByText("Refactor export");
      fireEvent.change(screen.getByRole("searchbox", { name: "Search activity" }), { target: { value: "zzz" } });
      expect(screen.getByText("No results")).toBeTruthy();
      expect(screen.getByRole("status").textContent).toBe("0 of 5");
    });
  });
});
