// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExternalAgentsSection } from "@/components/settings/external-agents-section";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LIMITS = { max_concurrent: 1, timeout_minutes: 30, default_budget_usd: 2, max_budget_usd: 20, max_worktrees: 8 };
const agents = (over: Record<string, unknown> = {}) => ({ enabled: false, agents: [{ agent: "claude", installed: true, version: "2.1.261", token: true }], token_secret: "claude_code_oauth_token", limits: LIMITS, ...over });
const run = (over: Record<string, unknown> = {}) => ({
  id: "r1", agent: "claude", status: "completed", title: "Fix the failing test", summary: "Changed 2 files", repo: "D:/repo", worktree_id: "0123456789ab", branch: "works/agent-0123456789ab",
  base_commit: "a".repeat(40), conversation_id: null, error: null, error_kind: null, exit_code: 0, cost_usd: 0.12, created_at: "2026-10-26T01:00:00+00:00", finished_at: "2026-10-26T01:05:00+00:00",
  merged_at: null, merged_into: null, merge_commit: null, worktree_exists: true, ...over,
});
const DIFF = (over: Record<string, unknown> = {}) => ({
  run: run(), files: ["a.txt", "new.py"], sensitive: [], blocked: [], stat: "2 files changed", patch: "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1,2 @@\n one\n+two\n", truncated: false, mergeable: true, ...over,
});

describe("External agents pane", () => {
  it("shows the switch off by default with the detection status, limits and the risk notice", async () => {
    stubBackend({ "GET /api/external-agents": agents(), "GET /api/agent-runs": { runs: [] } });
    renderWithApp(<ExternalAgentsSection />);
    const toggle = (await screen.findByRole("switch", { name: "Allow Claude Code to work on my code" }));
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Installed")).toBeTruthy();
    expect(screen.getByText("Version 2.1.261")).toBeTruthy();
    expect(screen.getByText("Saved")).toBeTruthy();
    expect(screen.getByText(/1 agent at a time · 30 minutes per task · budget \$2\.00 by default \(at most \$20\.00\) · 8 worktrees kept/)).toBeTruthy();
    expect(screen.getByText(/not sandboxed/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Models & keys" })).toBeTruthy();
    expect(screen.getByText("No coding agent runs yet.")).toBeTruthy();
  });

  it("shows the Coding rules card off by default and saves the chosen level", async () => {
    const calls = stubBackend({ "GET /api/external-agents": agents(), "GET /api/agent-runs": { runs: [] }, "GET /api/ui-settings": { coding_rules: "off" }, "PUT /api/ui-settings": { coding_rules: "full" } });
    renderWithApp(<ExternalAgentsSection />);
    expect(await screen.findByText("No extra rules are added. Applies to coding tasks only.")).toBeTruthy();
    expect(screen.getByText("Rules text from Ponytail (MIT License).")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Off" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("radio", { name: "Full" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ coding_rules: "full" }));
  });

  it("turns the switch on and off through the backend", async () => {
    const calls = stubBackend({ "GET /api/external-agents": agents(), "PUT /api/external-agents/settings": agents({ enabled: true }), "GET /api/agent-runs": { runs: [] } });
    renderWithApp(<ExternalAgentsSection />);
    fireEvent.click(await screen.findByRole("switch", { name: "Allow Claude Code to work on my code" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/external-agents/settings")?.body).toEqual({ enabled: true }));
  });

  it("explains what is missing when Claude Code or the token is absent", async () => {
    stubBackend({ "GET /api/external-agents": agents({ agents: [{ agent: "claude", installed: false, version: null, token: false }] }), "GET /api/agent-runs": { runs: [] } });
    renderWithApp(<ExternalAgentsSection />);
    expect(await screen.findByText("Not found")).toBeTruthy();
    expect(screen.getByText("Not saved")).toBeTruthy();
    expect(screen.getByText(/claude setup-token/)).toBeTruthy();
  });

  it("lists runs and reviews the changes of one, pointing to the assistant for merging", async () => {
    stubBackend({ "GET /api/external-agents": agents({ enabled: true }), "GET /api/agent-runs": { runs: [run()] }, "GET /api/agent-runs/r1/diff": DIFF() });
    renderWithApp(<ExternalAgentsSection />);
    expect(await screen.findByText("Fix the failing test")).toBeTruthy();
    expect(screen.getByText("Finished")).toBeTruthy();
    expect(screen.getByText("Changed 2 files")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Review changes" }));
    expect(await screen.findByText("2 files changed")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Proposed changes" })).toBeTruthy();
    expect(screen.getByText(/ask the assistant/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /merge/i })).toBeNull(); // merging only exists through the approval card in chat
  });

  it("warns about files that can never be merged automatically", async () => {
    stubBackend({ "GET /api/external-agents": agents(), "GET /api/agent-runs": { runs: [run()] }, "GET /api/agent-runs/r1/diff": DIFF({ blocked: [".github/workflows/ci.yml"], mergeable: false }) });
    renderWithApp(<ExternalAgentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Review changes" }));
    expect(await screen.findByText(/can never be merged automatically: \.github\/workflows\/ci\.yml/)).toBeTruthy();
  });

  it("shows merged runs and failures, and stops a running one", async () => {
    const calls = stubBackend({
      "GET /api/external-agents": agents(),
      "GET /api/agent-runs": { runs: [run({ id: "r2", status: "running", title: "Working", summary: "" }), run({ id: "r3", merged_into: "main", title: "Done and merged" }), run({ id: "r4", status: "failed", error: "The Claude Code token was rejected", title: "Broken", worktree_exists: false })] },
      "POST /api/agent-runs/r2/stop": { run_id: "r2", status: "cancelled" },
    });
    renderWithApp(<ExternalAgentsSection />);
    expect(await screen.findByText("Merged into main")).toBeTruthy();
    expect(screen.getByText("The Claude Code token was rejected")).toBeTruthy();
    expect(screen.getByText(/worktree removed/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/agent-runs/r2/stop")).toBe(true));
  });

  it("removes a worktree only after confirmation", async () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    const calls = stubBackend({ "GET /api/external-agents": agents(), "GET /api/agent-runs": { runs: [run()] }, "DELETE /api/agent-runs/r1/worktree": { removed: true } });
    renderWithApp(<ExternalAgentsSection />);
    const remove = await screen.findByRole("button", { name: "Remove worktree" });
    fireEvent.click(remove);
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(confirm.mock.calls[0][0]).toMatch(/Remove this worktree\?[\s\S]*Changes that were not merged are lost/);
    expect(calls.some((call) => call.key === "DELETE /api/agent-runs/r1/worktree")).toBe(false);
    fireEvent.click(remove);
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/agent-runs/r1/worktree")).toBe(true));
  });
});
