// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeveloperSection } from "@/components/settings/developer-section";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const status = (over: Record<string, unknown> = {}) => ({ enabled: false, token_set: false, running: false, port: 8766, url: "http://127.0.0.1:8766/mcp", error: null, ...over });

const code = (over: Record<string, unknown> = {}) => ({ enabled: false, docker_ready: true, image: "python:3.12-slim", timeout_seconds: 120, memory: "512m", rpc_tools: ["list_dir", "read_file", "search_files"], ...over });

describe("Developer pane: MCP server", () => {
  it("is off by default, cannot be turned on without a token, and shows the address", async () => {
    stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code() });
    renderWithApp(<DeveloperSection />);
    const toggle = (await screen.findByRole("checkbox", { name: "Turn on the MCP server" })) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(toggle.disabled).toBe(true);
    expect(screen.getByText("Not created")).toBeTruthy();
    expect(screen.getByText("http://127.0.0.1:8766/mcp")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Create token" })).toBeTruthy();
  });

  it("shows a new token once and never asks the status for it", async () => {
    const calls = stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code(), "POST /api/mcp-serve/token": { ...status({ token_set: true }), token: "wmcp_abc123" } });
    renderWithApp(<DeveloperSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Create token" }));
    expect(await screen.findByText("wmcp_abc123")).toBeTruthy();
    expect(calls.some((call) => call.key === "POST /api/mcp-serve/token")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "I have copied it" }));
    await waitFor(() => expect(screen.queryByText("wmcp_abc123")).toBeNull());
  });

  it("turns the server on once a token exists", async () => {
    const calls = stubBackend({ "GET /api/mcp-serve": status({ token_set: true }), "GET /api/execute-code": code(), "PUT /api/mcp-serve": status({ token_set: true, enabled: true, running: true }) });
    renderWithApp(<DeveloperSection />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Turn on the MCP server" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/mcp-serve")?.body).toEqual({ enabled: true }));
  });
});

describe("Developer pane: run code", () => {
  it("is off by default and shows Docker status and the limits", async () => {
    stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code({ docker_ready: false }) });
    renderWithApp(<DeveloperSection />);
    const toggle = (await screen.findByRole("checkbox", { name: "Allow the assistant to run code" })) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.getByText("Not running")).toBeTruthy();
    expect(screen.getByText(/No network · 512m memory · 120 seconds per run/)).toBeTruthy();
    expect(screen.getByText(/Not mounted/)).toBeTruthy();
  });

  it("turns the tool on through the backend", async () => {
    const calls = stubBackend({ "GET /api/mcp-serve": status(), "GET /api/execute-code": code(), "PUT /api/execute-code": code({ enabled: true }) });
    renderWithApp(<DeveloperSection />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Allow the assistant to run code" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/execute-code")?.body).toEqual({ enabled: true }));
  });
});
