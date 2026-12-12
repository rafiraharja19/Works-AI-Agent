// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectorsCard } from "@/components/inspector/connectors-card";
import { ContextCard } from "@/components/inspector/context-card";
import { EnvironmentCard } from "@/components/inspector/environment-card";
import { CONTEXT_HIGH_RATIO, CONTEXT_WARN_RATIO, contextLevel, contextView, formatK, formatTokens, limitSourceLabel, percentOf } from "@/lib/context-usage";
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

  it("ambang satu sumber: header, status kartu, dan strip chat", () => {
    expect([CONTEXT_WARN_RATIO, CONTEXT_HIGH_RATIO]).toEqual([0.6, 0.85]);
    const base = { limit_tokens: 100_000, model: "m", breakdown: [{ source: "messages" as const, tokens: 1, count: 1 }], autocompact_buffer_tokens: 20_000 };
    expect(contextView({ ...base, used_tokens: 84_999 })).toMatchObject({ low: false, over: false });
    expect(contextView({ ...base, used_tokens: 85_000 })).toMatchObject({ low: true, over: false, room: 15_000 });
    expect(contextView({ ...base, used_tokens: 100_000 })).toMatchObject({ low: true, over: false, free: 0, buffer: 0 });
    expect(contextView({ ...base, used_tokens: 100_001 })).toMatchObject({ low: false, over: true, room: -1 });
    expect(contextView({ ...base, used_tokens: 90_000 })?.buffer).toBe(10_000);
  });

  it("satu pemformat persen dan satu pemformat K/M di kartu", () => {
    expect(percentOf(114_100, 200_000)).toBe("57.0%");
    expect(percentOf(114_100, 200_000, 0)).toBe("57%");
    expect(percentOf(5_000_000, 1000, 0)).toBe("999%");
    expect(formatK(79_600)).toBe("79.6K");
    expect(formatK(5000)).toBe("5,000");
    expect(formatK(1_200_000)).toBe("1.2M");
  });

  it("label sumber batas: hanya provider dan perkiraan berlabel", () => {
    expect(limitSourceLabel("provider")).toBe("Set by Ollama");
    expect(limitSourceLabel("estimate")).toBe("Estimated limit");
    for (const source of ["capability", "registry", "unknown", null, undefined] as const) expect(limitSourceLabel(source)).toBeNull();
  });

  it("memformat token ringkas", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(12_340)).toBe("12.3k");
    expect(formatTokens(128_000)).toBe("128k");
    expect(formatTokens(1_048_576)).toBe("1.0M");
  });
});

describe("ContextCard", () => {
  it("menampilkan meter dengan nilai persen dan tombol Shorten history", async () => {
    const onCompact = vi.fn();
    stubBackend({ "GET /api/conversations/c1/context": { used_tokens: 90_000, limit_tokens: 100_000, model: "m" } });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={onCompact} />, "/chat");
    const meter = await screen.findByRole("meter", { name: /Context used/ });
    expect(meter.getAttribute("aria-valuenow")).toBe("90");
    expect(meter.getAttribute("data-level")).toBe("high");
    fireEvent.click(screen.getByRole("button", { name: "Shorten history" }));
    expect(onCompact).toHaveBeenCalledTimes(1);
  });

  it("tanpa batas model tidak menampilkan meter, hanya perkiraan token", async () => {
    stubBackend({ "GET /api/conversations/c1/context": { used_tokens: 12_340, limit_tokens: null, model: null } });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={() => undefined} />, "/chat");
    expect(await screen.findByText(/12\.3K tokens/)).toBeTruthy();
    expect(screen.queryByRole("meter")).toBeNull();
  });

  it("selama giliran berjalan kartu menyegarkan pemakaian secara berkala (14b.9d)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const calls = stubBackend({ "GET /api/conversations/c1/context": { used_tokens: 1000, limit_tokens: 100_000, model: "m" } });
      renderWithApp(<ContextCard conversationId="c1" pending onCompact={() => undefined} />, "/chat");
      await screen.findByRole("meter", { name: /Context used/ });
      const countContext = () => calls.filter((call) => call.key === "GET /api/conversations/c1/context").length;
      const before = countContext();
      await vi.advanceTimersByTimeAsync(11_000);
      expect(countContext()).toBeGreaterThanOrEqual(before + 2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("disembunyikan tanpa percakapan", async () => {
    const calls = stubBackend({});
    renderWithApp(<ContextCard conversationId={null} pending={false} onCompact={() => undefined} />, "/chat");
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.queryByRole("region", { name: /Context/ })).toBeNull();
    expect(calls).toHaveLength(0);
  });
});

const BREAKDOWN = [
  { source: "messages", tokens: 79_600, count: 42 },
  { source: "system_prompt", tokens: 10_100, count: 0 },
  { source: "mcp_tools", tokens: 21_600, count: 40 },
  { source: "skills", tokens: 0, count: 0 },
  { source: "memory", tokens: 0, count: 0 },
  { source: "system_tools", tokens: 2_800, count: 12 },
  { source: "attachments", tokens: 0, count: 0 },
];

describe("ContextCard stacked bar (31.2b)", () => {
  const data = (extra: object) => ({ used_tokens: 114_100, limit_tokens: 200_000, model: "m", breakdown: BREAKDOWN, autocompact_buffer_tokens: 40_000, free_tokens: 45_900, tokens_until_autocompact: 45_900, ...extra });

  it("menggambar bar role=img, daftar tanpa kategori 0, sisa sebelum autocompact", async () => {
    const onCompact = vi.fn();
    stubBackend({ "GET /api/conversations/c1/context": data({}) });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={onCompact} />, "/chat");
    const bar = await screen.findByRole("img", { name: /114\.1K of 200K tokens used \(57%\)\. Largest: Messages 79\.6K, MCP tools 21\.6K, System prompt 10\.1K/ });
    expect(bar.querySelectorAll("i[aria-hidden]").length).toBe(6);
    expect(screen.queryByText("Skills")).toBeNull();
    expect(screen.queryByText("Attachments")).toBeNull();
    expect(screen.getByText("Reserved buffer")).toBeTruthy();
    expect(screen.getByText("Free space")).toBeTruthy();
    expect(screen.getByText("40 items")).toBeTruthy();
    expect(screen.getByText("85.9K left before the model limit")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Shorten history" }));
    expect(onCompact).toHaveBeenCalledTimes(1);
  });

  it("fokus keyboard pada baris rincian menampilkan tooltip yang sama dengan segmen (R14)", async () => {
    stubBackend({ "GET /api/conversations/c1/context": data({}) });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={() => undefined} />, "/chat");
    const row = (await screen.findByText("Messages")).closest("li") as HTMLElement;
    expect(row.tabIndex).toBe(0);
    row.focus();
    expect((await screen.findAllByText(/Messages · [\d,]+ tokens · \S+ of limit/)).length).toBeGreaterThan(0);
  });

  it("Attachments tampil bila tokens > 0; Compact nonaktif saat giliran berjalan", async () => {
    stubBackend({ "GET /api/conversations/c1/context": data({ breakdown: [...BREAKDOWN.slice(0, 6), { source: "attachments", tokens: 6_400, count: 3 }] }) });
    renderWithApp(<ContextCard conversationId="c1" pending onCompact={() => undefined} />, "/chat");
    expect(await screen.findByText("Attachments")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Shorten history" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("dekat limit (>= 85%): peringatan hampir penuh, tanpa klaim auto-compact", async () => {
    stubBackend({ "GET /api/conversations/c1/context": data({ used_tokens: 170_000, tokens_until_autocompact: 0, free_tokens: 0 }) });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={() => undefined} />, "/chat");
    expect(await screen.findByText("30K left before the model limit")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/nearly full/);
    expect(document.body.textContent).not.toMatch(/auto-?compact/i);
  });

  it("melewati limit model: peringatan merah, Compact primary", async () => {
    stubBackend({ "GET /api/conversations/c1/context": data({ used_tokens: 210_000, tokens_until_autocompact: 0, free_tokens: 0 }) });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={() => undefined} />, "/chat");
    expect(await screen.findByText("Over the model limit")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/passed the model limit by 10K/);
    expect(document.body.textContent).not.toMatch(/auto-?compact/i);
  });

  it("menampilkan model dan label sumber batas", async () => {
    stubBackend({ "GET /api/conversations/c1/context": data({ model: "llama3:8b", limit_tokens: 16_384, limit_source: "provider" }) });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={() => undefined} />, "/chat");
    expect(await screen.findByText("llama3:8b")).toBeTruthy();
    expect(screen.getByText("Set by Ollama")).toBeTruthy();
    expect(screen.getByText("114.1K / 16.4K")).toBeTruthy();
  });

  it("limit perkiraan diberi label; limit resmi tanpa label", async () => {
    stubBackend({ "GET /api/conversations/c1/context": data({ limit_source: "estimate" }) });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={() => undefined} />, "/chat");
    expect(await screen.findByText("Estimated limit")).toBeTruthy();
  });

  it("limit null: daftar + About NNK tokens, tombol tetap, tanpa bar segmen", async () => {
    stubBackend({ "GET /api/conversations/c1/context": data({ limit_tokens: null, model: null, autocompact_buffer_tokens: null, free_tokens: null, tokens_until_autocompact: null }) });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={() => undefined} />, "/chat");
    expect(await screen.findByText("About 114.1K tokens")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Shorten history" })).toBeTruthy();
    expect(screen.queryByText("Free space")).toBeNull();
  });

  it("respons lama tanpa breakdown tetap aman", async () => {
    stubBackend({ "GET /api/conversations/c1/context": { used_tokens: 5000, limit_tokens: 100_000, model: "m", breakdown: null } });
    renderWithApp(<ContextCard conversationId="c1" pending={false} onCompact={() => undefined} />, "/chat");
    expect(await screen.findByText(/5,000 \/ 100K tokens/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Shorten history" })).toBeTruthy();
  });
});

describe("EnvironmentCard", () => {
  const base = {
    "GET /api/conversations/c1/model": { model: "gemini-pro", available: [{ id: "gemini-pro", provider_id: "google" }] },
    "GET /api/conversations/c1/work-folder": { work_folder: "D:/proj/demo", is_default: false },
    "GET /api/remote": { enabled: false, hostname: "pc.tail.ts.net" },
  };
  afterEach(() => vi.unstubAllGlobals());

  it("menampilkan model · provider, folder, tanpa baris Mode", async () => {
    const calls = stubBackend({ ...base, "GET /api/conversations/c1/mode": { mode: "plan", last_mode: "manual", modes: [] } });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    expect(await screen.findAllByText("gemini-pro")).toHaveLength(2);
    expect(screen.getByText("· google")).toBeTruthy();
    expect(await screen.findByText("demo")).toBeTruthy();
    expect(screen.getByText("D:/proj")).toBeTruthy();
    expect(screen.queryByText("Mode")).toBeNull();
    expect(calls.some((call) => call.key === "GET /api/conversations/c1/mode")).toBe(false);
  });

  it("model kosong tampil sebagai Auto", async () => {
    stubBackend({ ...base, "GET /api/conversations/c1/model": { model: null, available: [] } });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    expect(await screen.findAllByText("Auto")).toHaveLength(2);
  });

  it("Change… memanggil pickFolder → PUT work-folder → memuat ulang folder", async () => {
    const pickFolder = vi.fn().mockResolvedValue("D:/proj/baru");
    vi.stubGlobal("works", { desktop: { pickFolder } });
    const calls = stubBackend({ ...base, "PUT /api/conversations/c1/work-folder": { work_folder: "D:/proj/baru", is_default: false } });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: "Change…" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/conversations/c1/work-folder")).toBe(true));
    expect(pickFolder).toHaveBeenCalledWith("D:/proj/demo");
    await waitFor(() => expect(calls.filter((call) => call.key === "GET /api/conversations/c1/work-folder").length).toBeGreaterThanOrEqual(2));
  });

  it("Change… tersembunyi saat diam (opacity-0) tetapi bisa difokus Tab dan tampil saat fokus", async () => {
    vi.stubGlobal("works", { desktop: { pickFolder: vi.fn() } });
    stubBackend(base);
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    const button = await screen.findByRole("button", { name: "Change…" });
    expect(button.className).toContain("opacity-0");
    expect(button.className).toContain("group-hover:opacity-100");
    expect(button.className).toContain("focus-visible:opacity-100");
    expect(button.closest(".group")?.className).toContain("focus-within:bg-surface");
    button.focus();
    expect(document.activeElement).toBe(button);
  });

  it("pickFolder dibatalkan: tidak ada PUT", async () => {
    vi.stubGlobal("works", { desktop: { pickFolder: vi.fn().mockResolvedValue(null) } });
    const calls = stubBackend(base);
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: "Change…" }));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls.some((call) => call.key.startsWith("PUT"))).toBe(false);
  });

  it("switch Remote control mengirim PUT /api/remote", async () => {
    const calls = stubBackend({ ...base, "PUT /api/remote": { enabled: true, hostname: "pc.tail.ts.net" } });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    fireEvent.click(await screen.findByRole("switch", { name: "Remote control" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/remote")).toBe(true));
  });

  it("switch mati bila host belum diatur; ikon Settings ada di header", async () => {
    stubBackend({ ...base, "GET /api/remote": { enabled: false, hostname: null } });
    renderWithApp(<EnvironmentCard conversationId="c1" />, "/chat");
    const toggle = await screen.findByRole("switch", { name: "Remote control" });
    expect((toggle as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Open settings" })).toBeTruthy();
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
