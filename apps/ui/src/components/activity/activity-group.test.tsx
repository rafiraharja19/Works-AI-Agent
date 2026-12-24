// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ActivityGroup } from "@/components/activity/activity-group";
import { issueActivityCommand } from "@/lib/activity-collapse";
import type { ToolActivityItem } from "@/lib/activity/model";
import { mapRow } from "@/lib/chat/persistence";
import { renderWithApp, stubBackend } from "@/test/render";

const item = (id: string, over: Partial<ToolActivityItem> = {}): ToolActivityItem => ({ id, name: "run_shell", kind: "shell", summary: `Run command ${id}`, target: `cmd-${id}`, status: "ok", ...over });

beforeEach(() => stubBackend({}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ActivityGroup (14b.9b)", () => {
  it("14c-4b: error approval_expired tampil sebagai kalimat Expired, bukan kode mentah (baris ringkas dan kartu)", async () => {
    const expired = item("a", { status: "error", error_code: "approval_expired" });
    const live = renderWithApp(<ActivityGroup items={[expired]} streaming />);
    await screen.findByText("Expired. The action was not run.");
    expect(live.container.textContent).not.toContain("approval_expired");
    live.unmount();
    const done = renderWithApp(<ActivityGroup items={[expired, item("b")]} streaming={false} />);
    await waitFor(() => expect(done.container.textContent).toContain("Expired. The action was not run."));
    expect(done.container.textContent).not.toContain("approval_expired");
  });

  it("saat giliran berjalan: baris ringkas satu per tool tanpa grup/kartu; selesai OK tetap baris", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "running" }), item("b", { kind: "read", name: "read_file", target: "D:/Docs", result_preview: "" })]} streaming />);
    await screen.findByText("Running a command…");
    expect(container.querySelectorAll("[data-compact-row]")).toHaveLength(2);
    expect(container.querySelector("[data-activity-group]")).toBeNull();
    expect(container.querySelector("[data-activity-card]")).toBeNull();
    expect(container.querySelector('[data-compact-row="read"]')?.textContent).toContain("D:/Docs");
  });

  it("14c-2: keluaran yang mengalir tampil terbuka di baris shell yang berjalan, dan hilang saat hasil akhir tiba", async () => {
    const one = "Reply from 127.0.0.1\n";
    const { container, rerender } = renderWithApp(<ActivityGroup items={[item("a", { status: "running", live_output: one })]} streaming />);
    await screen.findByText("Running a command…");
    expect(container.querySelector("[data-live-output]")?.textContent).toContain("Reply from 127.0.0.1");
    rerender(<ActivityGroup items={[item("a", { status: "running", live_output: `${one}Reply 2\n` })]} streaming />);
    expect(container.querySelector("[data-live-output]")?.textContent).toContain("Reply 2");
    rerender(<ActivityGroup items={[item("a", { status: "ok", result_preview: "done" })]} streaming />);
    expect(container.querySelector("[data-live-output]")).toBeNull();
  });

  it("baris ringkas list_dir: 'Listed <folder> · N items' (CC1)", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[item("l", { name: "list_dir", kind: "read", target: "D:/Backup", result_preview: "a\nb\nc" })]} streaming />);
    await waitFor(() => expect(container.querySelector('[data-compact-row="read"]')?.textContent).toBe("Listed D:/Backup · 3 items"));
  });

  it("baris ringkas: shell dengan keluaran bisa dibuka (chevron, aria-expanded); galat terbuka sendiri", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "ok", result_preview: "out-a" }), item("b", { status: "error", error_code: "E", result_preview: "boom" })]} streaming />);
    const buttons = await screen.findAllByRole("button");
    expect(buttons[0]!.getAttribute("aria-expanded")).toBe("false");
    expect(buttons[1]!.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(buttons[0]!);
    expect(buttons[0]!.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector("[data-activity-card]")).toBeNull();
  });

  it("peralihan stream → selesai: grup masuk tanpa animasi activity-enter (tanpa berkedip)", async () => {
    let finish: () => void = () => undefined;
    function Harness() {
      const [done, setDone] = useState(false);
      finish = () => setDone(true);
      return <ActivityGroup items={[item("a", { status: "ok" })]} streaming={!done} />;
    }
    const view = renderWithApp(<Harness />);
    await waitFor(() => expect(view.container.querySelector("[data-activity-compact]")).toBeTruthy());
    act(() => finish());
    const group = view.container.querySelector("[data-activity-group]")!;
    expect(group).toBeTruthy();
    expect(group.className).not.toContain("activity-enter");
    expect(view.container.querySelector("[data-activity-compact]")).toBeNull();
  });

  it("selesai OK menutup sendiri ±600 ms kemudian; label menjadi kalimat lampau", async () => {
    let finish: () => void = () => undefined;
    function Harness() {
      const [done, setDone] = useState(false);
      finish = () => setDone(true);
      return <ActivityGroup items={[done ? item("a", { status: "ok", duration_ms: 2500 }) : item("a", { status: "running" })]} streaming={!done} />;
    }
    const view = renderWithApp(<Harness />);
    await screen.findByText("Running a command…");
    vi.useFakeTimers();
    act(() => finish());
    // Baris ringkas diganti grup yang langsung tertutup (peralihan satu langkah, tanpa kartu yang menutup belakangan).
    expect(screen.getByRole("button", { name: /Ran 1 command/ }).getAttribute("aria-expanded")).toBe("false");
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    expect(view.container.querySelector("[data-activity-row]")).toBeNull();
    expect(view.container.textContent).toContain("2.5s");
  });

  it("galat tetap terbuka dengan kartu bertepi merah dan kode galat; label memuat '1 failed'", async () => {
    vi.useFakeTimers();
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "error", error_code: "E_BOOM", exit_code: 2 })]} streaming={false} />);
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: /1 failed/ }).getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[data-activity-card="shell"]')?.className).toContain("border-l-3");
        expect(screen.getByText("exit 2")).toBeTruthy();
  });

  it("pengguna bisa membuka grup yang tertutup dan baris identik digabung (×N)", async () => {
    vi.useFakeTimers();
    const same = (id: string) => item(id, { kind: "read", name: "read_file", summary: "Read a.txt", target: "a.txt" });
    const { container } = renderWithApp(<ActivityGroup items={[same("1"), same("2")]} streaming={false} />);
    await act(async () => {
      vi.advanceTimersByTime(900);
    });
    const header = screen.getByRole("button", { name: /Read 2 files/ });
    expect(header.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(header);
    expect(container.querySelectorAll("[data-activity-row]")).toHaveLength(1);
    expect(screen.getByText("(×2)")).toBeTruthy();
  });

  it("setelan Tool activity = expanded: grup selesai OK mulai terbuka, galat tetap terbuka, klik per giliran tetap menutup (L3.4)", async () => {
    stubBackend({ "GET /api/ui-settings": { tool_activity_view: "expanded" } });
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "ok", duration_ms: 1000 })]} streaming={false} />);
    const header = await screen.findByRole("button", { name: /Ran 1 command/ });
    await waitFor(() => expect(header.getAttribute("aria-expanded")).toBe("true"));
    expect(container.querySelector("[data-activity-row]")).not.toBeNull();
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("true");
  });

  it("setelan Tool activity = collapsed (bawaan): grup selesai OK mulai tertutup (L3.4)", async () => {
    stubBackend({ "GET /api/ui-settings": { tool_activity_view: "collapsed" } });
    renderWithApp(<ActivityGroup items={[item("a", { status: "ok", duration_ms: 1000 })]} streaming={false} />);
    const header = await screen.findByRole("button", { name: /Ran 1 command/ });
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(header.getAttribute("aria-expanded")).toBe("false");
  });

  it("Collapse all menutup grup dan baris, Expand all membukanya; pilihan manual sesudahnya menang (N14b-28)", async () => {
    const same = (id: string) => item(id, { kind: "read", name: "read_file", summary: "Read a.txt", target: "a.txt" });
    const { container } = renderWithApp(<ActivityGroup items={[same("1"), same("2")]} streaming={false} />);
    const header = await screen.findByRole("button", { name: /Read 2 files/ });
    act(() => issueActivityCommand("expand"));
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelectorAll("[data-activity-row]")).toHaveLength(1);
    act(() => issueActivityCommand("collapse"));
    expect(header.getAttribute("aria-expanded")).toBe("false");
    expect(container.querySelectorAll("[data-activity-row]")).toHaveLength(0);
    fireEvent.click(header);
    expect(header.getAttribute("aria-expanded")).toBe("true");
  });

  it("grup yang berjalan ikut menutup bila diperintah, dan grup baru sesudah perintah memakai aturan biasa (N14b-28)", async () => {
    const first = renderWithApp(<ActivityGroup items={[item("a", { status: "running" })]} streaming={false} />);
    const running = await first.findByRole("button", { name: /Running a command/ });
    act(() => issueActivityCommand("collapse"));
    expect(running.getAttribute("aria-expanded")).toBe("false");
    cleanup();
    renderWithApp(<ActivityGroup items={[item("b", { status: "running" })]} streaming={false} />);
    expect((await screen.findByRole("button", { name: /Running a command/ })).getAttribute("aria-expanded")).toBe("true");
  });

  it("output shell panjang: Show all N lines mengambil /api/shell-output; 404 menjadi pesan jujur", async () => {
    const lines = Array.from({ length: 20 }, (_, i) => `baris ${i + 1}`).join("\n");
    stubBackend({ "GET /api/shell-output/o1": { id: "o1", text: `${lines}\nbaris 21`, offset: 0, next_offset: null, total_chars: 100 } });
    const running = item("a", { status: "running", result_preview: lines, shell_output_id: "o1" });
    renderWithApp(<ActivityGroup items={[running]} streaming={false} />);
    fireEvent.click(await screen.findByRole("button", { name: /Show all/ }));
    await waitFor(() => expect(screen.getByText(/baris 21/)).toBeTruthy());
  });

  it("item yang dihentikan tampil cancelled dengan teks 'Stopped'", async () => {
    renderWithApp(<ActivityGroup items={[item("a", { status: "cancelled" })]} streaming={false} />);
    await screen.findByRole("button", { name: /Ran 1 command.*Stopped/ });
    expect(screen.getAllByText(/Stopped/).length).toBeGreaterThan(0);
  });

  it("G4b: kartu perintah dihentikan = ikon kotak + 'Stopped — …' di kepala; Recalled jadi baris sendiri di luar grup", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "cancelled" })]} streaming={false} />);
    await screen.findAllByText(/Stopped/);
    const card = container.querySelector('[data-activity-card="shell"]')!;
    expect(card.textContent).toContain("Stopped");
    expect(card.querySelector("button[aria-expanded]")).toBeNull(); // tanpa isi = tanpa tombol lipat
    cleanup();
    const memory = item("m", { name: "memory_search", kind: "search", summary: "Search memory", result_preview: JSON.stringify({ memories: [{ id: "1", content: "a" }, { id: "2", content: "b" }] }) });
    const view = renderWithApp(<ActivityGroup items={[memory, item("s", { name: "web_search", kind: "search", target: "q" })]} streaming={false} />);
    await screen.findByText("Recalled 2 memories");
    expect(view.container.querySelector("[data-recalled-row]")).toBeTruthy();
    fireEvent.click(screen.getByText("Open Memory"));
    expect(window.location.hash).toBe("#/memory");
    expect(view.container.querySelectorAll("[data-activity-group]").length).toBe(1);
  });

  it("G4b: item yang menunggu izin tidak tampil sebagai grup (hanya kartu izin); item lain tetap", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[item("w", { status: "waiting_approval" })]} streaming />);
    expect(container.querySelector("[data-activity-group]")).toBeNull();
    expect(screen.queryByText("Waiting for your approval…")).toBeNull();
    cleanup();
    const view = renderWithApp(<ActivityGroup items={[item("w", { status: "waiting_approval" }), item("o")]} streaming={false} />);
    await screen.findByRole("button", { name: /Ran 1 command/ });
    expect(view.container.querySelectorAll("[data-activity-card]").length).toBeLessThanOrEqual(1);
  });

  it("muat ulang riwayat: mapRow memulihkan toolActivity dari baris tersimpan", () => {
    const message = mapRow({
      id: "m1", conversation_id: "c", role: "assistant", content: "x", artifacts: null, attachments: null, images: null, image_url: null, model: null,
      response_protocol_version: 1, route: null, segments: null, sources: null, stages: null, web_sources: null, created_at: new Date().toISOString(),
      tool_activity: [item("a"), { rusak: true }] as never,
    });
    expect(message.toolActivity?.map((entry) => entry.id)).toEqual(["a"]);
  });
  it("G4a-2: kartu perintah ok tertutup bawaan, galat hanya 4 baris awal, copy menyalin perintah, grup MCP satu tool tertutup", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const lines = Array.from({ length: 9 }, (_, i) => `baris-${i + 1}`).join(String.fromCharCode(10));
    const items = [
      item("a", { target: "git status", result_preview: "clean" }),
      item("b", { status: "error", target: "npm test", exit_code: 1, result_preview: lines, shell_output_id: "o9" }),
    ];
    const { container } = renderWithApp(<ActivityGroup items={items} streaming={false} />);
    await act(async () => {
      vi.advanceTimersByTime(900);
    });
    const [ok, bad] = [...container.querySelectorAll("[data-activity-row]")];
    expect(ok!.querySelector("button[aria-expanded]")!.getAttribute("aria-expanded")).toBe("false");
    // CodeView: satu span [data-line] per baris (tanpa karakter baris baru di textContent).
    expect([...bad!.querySelectorAll("pre [data-line]")].map((row) => row.textContent)).toEqual(lines.split(String.fromCharCode(10)).slice(0, 4));
    expect(container.querySelectorAll("svg").length).toBeGreaterThan(0);
    await act(async () => {
      fireEvent.click(ok!.querySelector('[data-activity-copy]')!);
    });
    expect(writeText).toHaveBeenCalledWith("git status");
    expect(ok!.querySelector("[data-activity-copy]")!.getAttribute("aria-label")).toBe("Copied");
    cleanup();
    const mcp = item("m", { kind: "mcp", name: "mcp_call", server: "GitHub", target: "create_pull_request", input_summary: "{}", result_preview: "ok" });
    const view = renderWithApp(<ActivityGroup items={[mcp]} streaming={false} />);
    await act(async () => {
      vi.advanceTimersByTime(900);
    });
    expect(view.getByRole("button", { name: /GitHub · create_pull_request/ }).getAttribute("aria-expanded")).toBe("false");
  });
});
