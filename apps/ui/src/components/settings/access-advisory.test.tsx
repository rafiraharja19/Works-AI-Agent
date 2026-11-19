// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccessSection } from "@/components/settings/access-section";
import { mcpAdvisoryLines, mcpApprovalText, type McpAdvisory, type McpServer } from "@/lib/settings-api";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const adv = (status: McpAdvisory["status"], advisories: McpAdvisory["advisories"] = []): McpAdvisory => ({ status, package: "notes-mcp@1.4.1", advisories });
const SERVER = { id: "notes", transport: "stdio", command: "npx", args: ["-y", "notes-mcp@1.4.1"], manifest: { package: "notes-mcp@1.4.1", env: [], warnings: [], catalog: null } } as unknown as McpServer;
const PENDING = { transport: "stdio", command: "npx", args: ["-y", "notes-mcp@1.4.1"], cwd: null, url: null, env_refs: {}, trust: "ask", status: "pending", auth: "none", id: "notes", oauth: null, runtime: null };

describe("advisory lines (22.6-a, four mockup states)", () => {
  it("clean", () => expect(mcpAdvisoryLines(adv("clean"))).toEqual(["Advisories: No known advisories"]));
  it("ordinary advisory", () => {
    const lines = mcpAdvisoryLines(adv("advisories", [{ id: "GHSA-7q2p-x4vm-93rr", severity: "moderate", summary: "path traversal in file export" }]));
    expect(lines).toEqual(["Advisories: 1 advisory", "GHSA-7q2p-x4vm-93rr · moderate · path traversal in file export"]);
  });
  it("malware", () => expect(mcpAdvisoryLines(adv("malware", [{ id: "MAL-2026-1184", severity: null, summary: null }]))).toEqual(["Advisories: Blocked", "MAL-2026-1184 · this version is reported as malware."]));
  it("not checked", () => expect(mcpAdvisoryLines(adv("unchecked"))[0]).toBe("Advisories: Not checked"));
  it("nothing for skipped or unknown", () => {
    expect(mcpAdvisoryLines(adv("skipped"))).toEqual([]);
    expect(mcpAdvisoryLines(undefined)).toEqual([]);
  });
  it("is part of the approval text", () => expect(mcpApprovalText(SERVER, adv("clean"))).toContain("Advisories: No known advisories"));
});

describe("approving a package server", () => {
  it("shows the advisory in the approval card", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const calls = stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [PENDING] },
      "POST /api/mcp/servers/notes/advisory": adv("advisories", [{ id: "GHSA-7q2p-x4vm-93rr", severity: "moderate", summary: "path traversal" }]),
    });
    renderWithApp(<AccessSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(String(confirm.mock.calls[0][0])).toContain("GHSA-7q2p-x4vm-93rr");
    expect(calls.some((call) => call.key === "POST /api/mcp/servers/notes/approve")).toBe(false); // dibatalkan
  });

  it("shows no card for malware and the server refuses", async () => {
    const confirm = vi.spyOn(window, "confirm");
    const calls = stubBackend({
      "GET /api/permissions/folders": { folders: [] },
      "GET /api/mcp/servers": { servers: [PENDING] },
      "POST /api/mcp/servers/notes/advisory": adv("malware", [{ id: "MAL-2026-1184", severity: null, summary: null }]),
      "POST /api/mcp/servers/notes/approve": new Response(JSON.stringify({ detail: { code: "package_malware", message: "x" } }), { status: 409, headers: { "Content-Type": "application/json" } }),
    });
    renderWithApp(<AccessSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/mcp/servers/notes/approve")).toBe(true));
    expect(confirm).not.toHaveBeenCalled();
  });
});
