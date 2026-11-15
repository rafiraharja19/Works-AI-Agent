// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeveloperSection } from "@/components/settings/developer-section";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption } from "@/test/pick-option";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const status = (over: Record<string, unknown> = {}) => ({ enabled: false, token_set: false, running: false, port: 8766, url: "http://127.0.0.1:8766/mcp", error: null, ...over });

const code = (over: Record<string, unknown> = {}) => ({ enabled: false, docker_ready: true, image: "python:3.12-slim", timeout_seconds: 120, memory: "512m", rpc_tools: ["list_dir", "read_file", "search_files"], ...over });

describe("Developer pane: MCP server", () => {
  it("is off by default, cannot be turned on without a token, and shows the address", async () => {
    stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code(), "GET /api/agent-import": { items: [] }, "GET /api/tools-catalog": { items: [], counts: {} } });
    renderWithApp(<DeveloperSection />);
    const toggle = (await screen.findByRole("switch", { name: "Turn on the MCP server" })) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(toggle.disabled).toBe(true);
    expect(screen.getByText("Not created")).toBeTruthy();
    expect(screen.getByText("http://127.0.0.1:8766/mcp")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create token" })).toBeTruthy();
  });

  it("shows a new token once and never asks the status for it", async () => {
    const calls = stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code(), "GET /api/agent-import": { items: [] }, "GET /api/tools-catalog": { items: [], counts: {} }, "POST /api/mcp-serve/token": { ...status({ token_set: true }), token: "wmcp_abc123" } });
    renderWithApp(<DeveloperSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Create token" }));
    expect(await screen.findByText("wmcp_abc123")).toBeTruthy();
    expect(calls.some((call) => call.key === "POST /api/mcp-serve/token")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "I have copied it" }));
    await waitFor(() => expect(screen.queryByText("wmcp_abc123")).toBeNull());
  });

  it("masks the token with its last 4 characters, or only the mask when unknown", async () => {
    const base = { "GET /api/execute-code": code(), "GET /api/agent-import": { items: [] }, "GET /api/tools-catalog": { items: [], counts: {} } };
    stubBackend({ ...base, "GET /api/mcp-serve": status({ token_set: true, token_last4: "3f9a" }) });
    const first = renderWithApp(<DeveloperSection />);
    expect(await screen.findByText("••••••••3f9a")).toBeTruthy();
    first.unmount();
    stubBackend({ ...base, "GET /api/mcp-serve": status({ token_set: true, token_last4: null }) });
    renderWithApp(<DeveloperSection />);
    expect(await screen.findByText("••••••••")).toBeTruthy();
  });

  it("turns the server on once a token exists", async () => {
    const calls = stubBackend({ "GET /api/mcp-serve": status({ token_set: true }), "GET /api/execute-code": code(), "GET /api/agent-import": { items: [] }, "GET /api/tools-catalog": { items: [], counts: {} }, "PUT /api/mcp-serve": status({ token_set: true, enabled: true, running: true }) });
    renderWithApp(<DeveloperSection />);
    fireEvent.click(await screen.findByRole("switch", { name: "Turn on the MCP server" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/mcp-serve")?.body).toEqual({ enabled: true }));
  });
});

describe("Developer pane: compression preview and build", () => {
  it("shows the measured saving and the build commit", async () => {
    const compression = { mode: "shadow", tools: [], verdict: "worth_reviewing", totals: { calls: 4, observed_tokens: 10, saved_tokens: 2, saved_pct_of_tool_results: 20, saved_pct_of_input: 18.2, input_tokens: 100 } };
    stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code(), "GET /api/agent-import": { items: [] }, "GET /api/tools-catalog": { items: [], counts: {} }, "GET /api/usage": { compression }, "GET /health": { status: "healthy", build: { commit: "ab55a05ffff" } } });
    renderWithApp(<DeveloperSection />);
    expect(await screen.findByText("Would save 18% of input tokens this week")).toBeTruthy();
    expect(await screen.findByText("commit ab55a05")).toBeTruthy();
  });
});

describe("Developer pane: run code", () => {
  it("is off by default and shows Docker status and the limits", async () => {
    stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code({ docker_ready: false }), "GET /api/agent-import": { items: [] }, "GET /api/tools-catalog": { items: [], counts: {} } });
    renderWithApp(<DeveloperSection />);
    const toggle = (await screen.findByRole("switch", { name: "Allow the assistant to run code" })) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("Not running")).toBeTruthy();
    expect(screen.getByText(/No network · 512m memory · 120 seconds per run/)).toBeTruthy();
    expect(screen.getByText(/Not mounted/)).toBeTruthy();
  });

  it("turns the tool on through the backend", async () => {
    const calls = stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code(), "GET /api/agent-import": { items: [] }, "GET /api/tools-catalog": { items: [], counts: {} }, "PUT /api/execute-code": code({ enabled: true }) });
    renderWithApp(<DeveloperSection />);
    fireEvent.click(await screen.findByRole("switch", { name: "Allow the assistant to run code" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/execute-code")?.body).toEqual({ enabled: true }));
  });
});

describe("Developer pane: import from another agent", () => {
  const item = { id: "i1", agent: "hermes", kind: "memory", source_file: "memories/MEMORY.md", title: "Likes tea", content: "Likes tea.", status: "queued", created_at: "2026-10-26T01:00:00+00:00" };

  it("shows the review queue and approves an item", async () => {
    const calls = stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code(), "GET /api/agent-import": { items: [item] }, "POST /api/agent-import/i1/approve": { ...item, status: "approved" } });
    renderWithApp(<DeveloperSection />);
    expect(await screen.findByText("Likes tea.")).toBeTruthy();
    expect(screen.getByText("Hermes · memories/MEMORY.md")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/agent-import/i1/approve")).toBe(true));
  });

  it("scans the chosen assistant and reports what was found and skipped", async () => {
    const scan = { agent: "hermes", root: "D:/AI/Hermes", queued: [item], skipped: [{ file: "memories/MEMORY.md", reason: "a memory looks like it contains a key or password" }], skills: { queued: [{ id: "s1", name: "daily-plan" }], skipped: [], truncated: false }, warnings: [] };
    const calls = stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code(), "GET /api/agent-import": { items: [] }, "GET /api/tools-catalog": { items: [], counts: {} }, "POST /api/agent-import/scan": scan });
    renderWithApp(<DeveloperSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Scan" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/agent-import/scan")?.body).toEqual({ agent: "hermes" }));
    expect(await screen.findByText(/Found 1 text item and 1 skill in D:\/AI\/Hermes/)).toBeTruthy();
    expect(screen.getByText(/skipped, a memory looks like it contains a key or password/)).toBeTruthy();
    expect(screen.getByText("Nothing is waiting for review.")).toBeTruthy();
  });
});
