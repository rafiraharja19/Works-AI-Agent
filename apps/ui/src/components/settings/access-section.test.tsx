// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccessSection } from "@/components/settings/access-section";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BASE = { transport: "http", command: null, args: [], cwd: null, url: "https://docs.example/mcp", env_refs: {}, trust: "ask", status: "approved", auth: "oauth" };

describe("MCP server sign-in (OAuth)", () => {
  it("offers Sign in when the server needs it and starts the flow", async () => {
    const calls = stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [{ ...BASE, id: "docs", oauth: { signed_in: false, waiting: false, authorization_url: null }, runtime: { connected: false, needs_sign_in: true, error: "needs_sign_in" } }] },
      "POST /api/mcp/servers/docs/oauth/start": { status: "started" },
    });
    renderWithApp(<AccessSection />);
    expect(await screen.findByText("Needs sign-in")).toBeTruthy();
    expect(screen.queryByText("needs_sign_in")).toBeNull(); // kode internal tidak ditampilkan sebagai galat
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/mcp/servers/docs/oauth/start")).toBe(true));
  });

  it("shows the waiting state with a fallback link and hides Sign in meanwhile", async () => {
    stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [{ ...BASE, id: "docs", oauth: { signed_in: false, waiting: true, authorization_url: "https://login.example/authorize?state=1" }, runtime: null }] },
    });
    renderWithApp(<AccessSection />);
    expect(await screen.findByText("Waiting for sign-in")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open the sign-in page/ }).getAttribute("href")).toBe("https://login.example/authorize?state=1");
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
  });

  it("offers Sign out once connected and signs out", async () => {
    const calls = stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [{ ...BASE, id: "docs", oauth: { signed_in: true, waiting: false, authorization_url: null }, runtime: { connected: true, tools: [1, 2] } }] },
      "DELETE /api/mcp/servers/docs/oauth": { signed_out: true },
    });
    renderWithApp(<AccessSection />);
    expect(await screen.findByText("Signed in")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/mcp/servers/docs/oauth")).toBe(true));
  });

  it("flags a server whose tools changed and offers Approve again with a readable message", async () => {
    stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [{ ...BASE, auth: "none", id: "changed", oauth: null, reapproval: 1, runtime: { connected: false, tools: [], error: "tools_changed", warnings: ["The tools this server offers changed since you approved it; approve it again to use them."] } }] },
    });
    renderWithApp(<AccessSection />);
    expect(await screen.findByText("Changed since approval")).toBeTruthy();
    expect(screen.queryByText("tools_changed")).toBeNull(); // kode internal tidak tampil mentah
    expect(screen.getByText(/Review it and approve again to use it/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
  });

  it("does not show Approve for an approved server that did not change", async () => {
    stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [{ ...BASE, auth: "none", id: "steady", oauth: null, reapproval: 0, runtime: { connected: true, tools: [1] } }] },
    });
    renderWithApp(<AccessSection />);
    expect(await screen.findByText("steady")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByText("Changed since approval")).toBeNull();
  });

  it("does not show Sign in for servers without OAuth", async () => {
    stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [{ ...BASE, auth: "none", id: "plain", oauth: null, runtime: { connected: true, tools: [] } }] },
    });
    renderWithApp(<AccessSection />);
    expect(await screen.findByText("plain")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign in" })).toBeNull();
  });
});

describe("Allowed folders and outside access (8.2d)", () => {
  it("lists folders as name + parent with the access chip, and Add folder reveals the form", async () => {
    stubBackend({
      "GET /api/permissions/folders": { folders: [{ path: "D:\\VSCode\\Works", access: "readwrite" }] },
      "GET /api/mcp/servers": { servers: [] },
      "GET /api/outside-access": { enabled: false },
    });
    renderWithApp(<AccessSection />);
    expect(await screen.findByText("Works")).toBeTruthy();
    expect(screen.getByText("D:\\VSCode\\")).toBeTruthy();
    expect(screen.getByText("Read and write")).toBeTruthy();
    expect(screen.queryByLabelText("Folder path")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add folder" }));
    expect(screen.getByLabelText("Folder path")).toBeTruthy();
  });

  it("turns outside access on and shows the status line", async () => {
    const calls = stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [] },
      "GET /api/outside-access": { enabled: false },
      "PUT /api/outside-access": { enabled: true },
    });
    renderWithApp(<AccessSection />);
    const toggle = await screen.findByRole("switch", { name: "Outside allowed folders" });
    expect(screen.queryByText(/Each outside read still needs your approval/)).toBeNull();
    await waitFor(() => expect((toggle as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(toggle);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/outside-access")?.body).toEqual({ enabled: true }));
  });
});
