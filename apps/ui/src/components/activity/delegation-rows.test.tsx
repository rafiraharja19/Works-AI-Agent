// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DelegationRows } from "@/components/activity/delegation-rows";
import { renderWithApp, stubBackend } from "@/test/render";

const run = (status: string, over: Record<string, unknown> = {}) => ({
  id: "bg1", kind: "delegate", title: "2 subagent task(s)", status, conversation_id: null, source_conversation_id: "c1", error: null,
  created_at: "2026-11-03T00:00:00Z", finished_at: null, seen_at: null, ...over,
});

beforeEach(() => stubBackend({}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

describe("DelegationRows (14b.9c)", () => {
  it("tanpa subagen dan tugas latar tidak merender apa pun", () => {
    const { container } = renderWithApp(<DelegationRows conversationId="c1" />);
    expect(container.querySelector("[data-activity-delegation]")).toBeNull();
  });

  it("Started N subagents: anak baris per subagen, token, dan galat berwarna; terbuka selama ada yang berjalan", async () => {
    const { container } = renderWithApp(
      <DelegationRows
        conversationId="c1"
        subagents={[
          { runId: "r1", profile: "researcher", status: "completed", tokens: 12_345 },
          { runId: "r2", profile: "coder", status: "running", tokens: null },
          { runId: "r3", profile: "reviewer", status: "failed", tokens: null },
        ]}
      />,
    );
    const header = await screen.findByRole("button", { name: /Started 3 subagents/ });
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelectorAll("[data-subagent-row]")).toHaveLength(3);
    expect(screen.getByText("12,345 tokens")).toBeTruthy();
    expect(screen.getByText("Failed")).toBeTruthy();
  });

  it("C19-27: profil yang dipilih model tampil di baris tiap subagen", async () => {
    renderWithApp(
      <DelegationRows
        conversationId="c1"
        subagents={[
          { runId: "r1", profile: "pemindai-rahasia", status: "running", tokens: null },
          { runId: "r2", profile: "penulis-email", status: "running", tokens: null },
        ]}
      />,
    );
    expect(await screen.findByText("pemindai-rahasia")).toBeTruthy();
    expect(screen.getByText("penulis-email")).toBeTruthy();
  });

  it("semua selesai: tertutup bawaan, pengguna bisa membuka; satu subagen memakai kalimat tunggal", async () => {
    const { container } = renderWithApp(<DelegationRows conversationId="c1" subagents={[{ runId: "r1", profile: "researcher", status: "completed", tokens: null }]} />);
    const header = await screen.findByRole("button", { name: "Started a subagent" });
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelector("[data-subagent-row]")).toBeNull();
    fireEvent.click(header);
    expect(container.querySelectorAll("[data-subagent-row]")).toHaveLength(1);
  });

  it("L5.3: baris 'Profil · tugas' dengan tooltip teks penuh; tanpa task tetap nama profil", async () => {
    const long = "Bandingkan harga GPU cloud untuk tiga penyedia utama lalu rangkum ".repeat(2).trim();
    renderWithApp(
      <DelegationRows
        conversationId="c1"
        subagents={[
          { runId: "r1", profile: "researcher", status: "completed", tokens: null, task: long },
          { runId: "r2", profile: "coder", status: "completed", tokens: null },
        ]}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: /Started 2 subagents/ }));
    const full = screen.getByText(`researcher · ${long}`);
    expect(full.getAttribute("title")).toBe(`researcher · ${long}`);
    expect(full.className).toContain("truncate");
    expect(screen.getByText("coder").getAttribute("title")).toBe("coder");
  });

  it("L5.3: avatar memakai ikon/tint profil dan berdenyut hanya saat running; label aksesibel = nama profil", async () => {
    stubBackend({ "GET /api/subagents/profiles": { profiles: [{ name: "coder", icon: "code", tint: "violet" }] } });
    const { container } = renderWithApp(
      <DelegationRows
        conversationId="c1"
        subagents={[
          { runId: "r1", profile: "coder", status: "running", tokens: null, task: "tulis tes" },
          { runId: "r2", profile: "coder", status: "completed", tokens: null },
        ]}
      />,
    );
    await waitFor(() => expect(container.querySelector("[role=img].bg-status-pro-bg")).toBeTruthy());
    const avatars = screen.getAllByRole("img", { name: "coder" });
    expect(avatars[0].hasAttribute("data-running")).toBe(true);
    expect(avatars[1].hasAttribute("data-running")).toBe(false);
  });

  it("tugas latar berjalan lalu selesai (status hidup dari /api/background) → Open result ke Inbox", async () => {
    let status = "running";
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/api/background")) return new Response(JSON.stringify({ runs: [run(status)], max_active: 3 }), { status: 200, headers: { "Content-Type": "application/json" } });
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const { container } = renderWithApp(<DelegationRows conversationId="c1" background={[{ id: "bg1", title: "2 subagent task(s)", status: "running" }]} />);
    expect(await screen.findByText("Running in background · 2 subagent task(s)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open result" })).toBeNull();
    status = "completed";
    // Frame tidak membawa status akhir; baris mengikuti `GET /api/background`.
    cleanup();
    renderWithApp(<DelegationRows conversationId="c1" background={[{ id: "bg1", title: "2 subagent task(s)", status: "running" }]} />);
    await waitFor(() => expect(screen.getByText("Finished in background · 2 subagent task(s)")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Open result" }));
    expect(window.location.hash).toBe("#/inbox");
    expect(container).toBeTruthy();
  });

  it("tugas latar gagal tampil sebagai gagal tanpa tombol Open result", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ runs: [run("failed")], max_active: 3 }), { status: 200, headers: { "Content-Type": "application/json" } }));
    renderWithApp(<DelegationRows conversationId="c1" background={[{ id: "bg1", title: "t", status: "running" }]} />);
    expect(await screen.findByText(/Failed in background/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open result" })).toBeNull();
  });
});
