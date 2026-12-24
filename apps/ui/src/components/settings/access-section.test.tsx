// @vitest-environment jsdom
import { toast } from "sonner";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccessSection } from "@/components/settings/access-section";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption } from "@/test/pick-option";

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
    expect(await screen.findByText("Sign in to use this server.")).toBeTruthy();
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
    expect(await screen.findByText("Connected")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull(); // detail ada di dialog
    fireEvent.click(screen.getByRole("button", { name: "Configure" }));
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
    expect(await screen.findByText(/Review it and approve again to use it/)).toBeTruthy();
    expect(screen.queryByText("tools_changed")).toBeNull(); // kode internal tidak tampil mentah
    expect(screen.getByText("Error", { selector: "span.rounded-full" })).toBeTruthy();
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
    expect(screen.getByText("Connected", { selector: "span.rounded-full" })).toBeTruthy();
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

const SERVERS = [
  { ...BASE, auth: "none", id: "files", oauth: null, runtime: { connected: true, tools: [1, 2, 3] } },
  { ...BASE, id: "drive", oauth: { signed_in: false, waiting: false, authorization_url: null }, runtime: { connected: false, needs_sign_in: true, error: "needs_sign_in" } },
  { ...BASE, auth: "none", id: "brave", oauth: null, runtime: { connected: false, tools: [], error: "BRAVE_API_KEY is missing." } },
  { ...BASE, auth: "none", id: "sentry", oauth: null, status: "pending", runtime: null },
];

describe("MCP list, filter and detail dialog (L3.6)", () => {
  async function renderList() {
    stubBackend({ "GET /api/permissions/folders": { folders: [] }, "GET /api/mcp/servers": { servers: SERVERS } });
    renderWithApp(<AccessSection />);
    await screen.findByText("files");
  }
  const rows = () => ["files", "drive", "brave", "sentry"].filter((id) => screen.queryByText(id));

  it("lists every server compactly with a status badge and reason, and counts per status", async () => {
    await renderList();
    expect(rows()).toEqual(["files", "drive", "brave", "sentry"]);
    expect(screen.getByText("BRAVE_API_KEY is missing.")).toBeTruthy();
    expect(screen.getByText("Waiting for approval")).toBeTruthy();
    expect(screen.queryByText("3 tools")).toBeNull(); // detail hanya di dialog
    expect(screen.getByText("4 of 4")).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: "Filter servers by status" }));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["All 4", "Connected 1", "Needs sign-in 1", "Error 1", "Pending 1"]);
  });

  it.each([
    ["Connected 1", ["files"]],
    ["Needs sign-in 1", ["drive"]],
    ["Error 1", ["brave"]],
    ["Pending 1", ["sentry"]],
  ])("filters by %s", async (name, expected) => {
    await renderList();
    pickOption("Filter servers by status", name);
    expect(rows()).toEqual(expected);
    expect(screen.getByText(`${expected.length} of 4`)).toBeTruthy();
  });

  it("searches by name", async () => {
    await renderList();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search servers" }), { target: { value: "bra" } });
    expect(rows()).toEqual(["brave"]);
  });

  it("expands the detail in place (no dialog) with the error and the actions", async () => {
    await renderList();
    fireEvent.click(screen.getAllByRole("button", { name: "Configure" })[2]); // urutan baris: files, drive, brave
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByRole("region", { name: "Settings for brave" })).toBeTruthy();
    expect(screen.getAllByText("BRAVE_API_KEY is missing.").length).toBe(2); // baris + rincian
    expect(screen.getByRole("button", { name: "Delete" })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Configure" })[2]);
    expect(screen.queryByRole("region", { name: "Settings for brave" })).toBeNull(); // klik lagi = tutup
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

  it("Browse fills the folder path but does not grant access by itself (L3.13a)", async () => {
    const calls = stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [] },
      "GET /api/outside-access": { enabled: false },
    });
    vi.stubGlobal("works", { desktop: { pickFolder: vi.fn(async () => "D:/picked") } });
    Object.defineProperty(window, "works", { value: { desktop: { pickFolder: vi.fn(async () => "D:/picked") } }, configurable: true });
    renderWithApp(<AccessSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Add folder" }));
    fireEvent.click(await screen.findByRole("button", { name: "Browse…" }));
    await waitFor(() => expect((screen.getByLabelText("Folder path") as HTMLInputElement).value).toBe("D:/picked"));
    expect(calls.some((call) => call.key.startsWith("POST /api/permissions/folders"))).toBe(false);
    Reflect.deleteProperty(window, "works");
  });
});

describe("Allowed folders (dialog Windows)", () => {
  const submit = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Add folder" }));
    fireEvent.change(document.getElementById("allowed-folder-path") as HTMLInputElement, { target: { value: "D:\\Data" } });
    fireEvent.click(screen.getByRole("button", { name: "Allow folder" }));
  };
  const stub = () => stubBackend({ "GET /api/permissions/folders": { folders: [] }, "GET /api/mcp/servers": { servers: [] } });

  it("menambah lewat jembatan desktop, bukan POST dari renderer", async () => {
    const calls = stub();
    const grantFolder = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("works", { desktop: { grantFolder } });
    renderWithApp(<AccessSection />);
    await submit();
    await waitFor(() => expect(grantFolder).toHaveBeenCalledWith({ kind: "allowed", path: "D:\\Data", access: "read" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Allow folder" })).toBeNull());
    expect(calls.some((c) => c.key === "POST /api/permissions/folders")).toBe(false);
  });

  it("batal: formulir tetap terbuka, tanpa galat dan tanpa pesan sukses", async () => {
    stub();
    const grantFolder = vi.fn().mockResolvedValue({ cancelled: true });
    vi.stubGlobal("works", { desktop: { grantFolder } });
    const success = vi.spyOn(toast, "success");
    const failure = vi.spyOn(toast, "error");
    renderWithApp(<AccessSection />);
    await submit();
    await waitFor(() => expect((screen.getByRole("button", { name: "Allow folder" }) as HTMLButtonElement).disabled).toBe(false));
    expect(grantFolder).toHaveBeenCalledOnce();
    expect(success).not.toHaveBeenCalled();
    expect(failure).not.toHaveBeenCalled();
  });
});
