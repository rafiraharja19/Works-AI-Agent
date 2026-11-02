// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectorsCard } from "@/components/inspector/connectors-card";
import { ContextCard } from "@/components/inspector/context-card";
import { EnvironmentCard } from "@/components/inspector/environment-card";
import { contextLevel, formatTokens } from "@/lib/context-usage";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(cleanup);

describe("context-usage", () => {
  it("ambang warna: <60% ok, 60-85% warn, >=85% high", () => {
    expect(contextLevel(0.1)).toBe("ok");
    expect(contextLevel(0.6)).toBe("warn");
    expect(contextLevel(0.849)).toBe("warn");
    expect(contextLevel(0.85)).toBe("high");
    expect(contextLevel(1.4)).toBe("high");
  });

  it("memformat token ringkas", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(12_340)).toBe("12.3k");
    expect(formatTokens(128_000)).toBe("128k");
    expect(formatTokens(1_048_576)).toBe("1.0M");
  });
});

describe("ContextCard", () => {
  it("menampilkan meter dengan nilai persen dan tombol Compact", async () => {
    const onCompact = vi.fn();
    stubBackend({ "GET /api/conversations/c1/context": { used_tokens: 90_000, limit_tokens: 100_000, model: "m" } });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={onCompact} />, "/chat");
    const meter = await screen.findByRole("meter", { name: /Context used/ });
    expect(meter.getAttribute("aria-valuenow")).toBe("90");
    expect(meter.getAttribute("data-level")).toBe("high");
    fireEvent.click(screen.getByRole("button", { name: /Context/ }));
    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    expect(onCompact).toHaveBeenCalledTimes(1);
  });

  it("tanpa batas model tidak menampilkan meter, hanya perkiraan token", async () => {
    stubBackend({ "GET /api/conversations/c1/context": { used_tokens: 12_340, limit_tokens: null, model: null } });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={() => undefined} />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: /Context/ }));
    expect(await screen.findByText(/12\.3k tokens/)).toBeTruthy();
    expect(screen.queryByRole("meter")).toBeNull();
  });

  it("disembunyikan tanpa percakapan", async () => {
    const calls = stubBackend({});
    renderWithApp(<ContextCard conversationId={null} pending={false} onCompact={() => undefined} />, "/chat");
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole("region", { name: /Context/ })).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

describe("EnvironmentCard", () => {
  it("menampilkan model dan mode percakapan", async () => {
    stubBackend({
      "GET /api/conversations/c1/model": { model: "gemini-pro", available: [] },
      "GET /api/conversations/c1/mode": { mode: "plan", last_mode: "manual", modes: ["manual", "plan", "auto"] },
    });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    expect((await screen.findAllByText("gemini-pro")).length).toBeGreaterThan(0);
    expect(screen.getByText("Plan")).toBeTruthy();
  });

  it("model kosong tampil sebagai Auto", async () => {
    stubBackend({
      "GET /api/conversations/c1/model": { model: null, available: [] },
      "GET /api/conversations/c1/mode": { mode: "manual", last_mode: "manual", modes: ["manual", "plan", "auto"] },
    });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    expect((await screen.findAllByText("Auto")).length).toBeGreaterThan(0);
  });
});

describe("EnvironmentCard: folder dan Remote control", () => {
  it("menampilkan folder kerja dan saklar Remote control yang menyimpan lewat PUT /api/remote", async () => {
    const calls = stubBackend({
      "GET /api/conversations/c1/model": { model: null, available: [] },
      "GET /api/conversations/c1/mode": { mode: "manual", last_mode: "manual", modes: ["manual", "plan", "auto"] },
      "GET /api/permissions/folders": { folders: [{ path: "D:/VSCode/Works-AI-Agent", access: "readwrite" }] },
      "GET /api/remote": { enabled: false, hostname: "laptop.ts.net" },
      "PUT /api/remote": { enabled: true, hostname: "laptop.ts.net" },
    });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    expect(await screen.findByText("Works-AI-Agent")).toBeTruthy();
    fireEvent.click(await screen.findByRole("switch", { name: "Remote control" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/remote")?.body).toEqual({ remote_hostname: "laptop.ts.net", remote_enabled: true }));
  });

  it("saklar nonaktif bila host name belum diisi", async () => {
    stubBackend({
      "GET /api/conversations/c1/model": { model: null, available: [] },
      "GET /api/remote": { enabled: false, hostname: "" },
    });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    expect((await screen.findByRole("switch", { name: "Remote control" })).hasAttribute("disabled")).toBe(true);
  });
});

describe("ConnectorsCard", () => {
  const server = (id: string, extra: Record<string, unknown>) => ({ id, transport: "http", command: null, args: [], cwd: null, url: "https://x", env_refs: {}, trust: "ask", status: "approved", ...extra });

  it("daftar server disetujui dengan status; Sign in memulai OAuth", async () => {
    const calls = stubBackend({
      "GET /api/mcp/servers": { servers: [server("docs", { runtime: { connected: true, tools: [] } }), server("gmail", { auth: "oauth", oauth: { signed_in: false, waiting: false, authorization_url: null }, runtime: { needs_sign_in: true } }), server("denied", { status: "denied" })] },
      "POST /api/mcp/servers/gmail/oauth/start": { status: "started" },
    });
    renderWithApp(<ConnectorsCard />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: /Connectors/ }));
    expect(await screen.findByText("docs")).toBeTruthy();
    expect(screen.getByText("Connected")).toBeTruthy();
    expect(screen.queryByText("denied")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign in to gmail" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/mcp/servers/gmail/oauth/start")).toBe(true));
  });

  it("kartu disembunyikan bila tidak ada server", async () => {
    stubBackend({ "GET /api/mcp/servers": { servers: [] } });
    renderWithApp(<ConnectorsCard />, "/chat");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("button", { name: /Connectors/ })).toBeNull();
  });
});
