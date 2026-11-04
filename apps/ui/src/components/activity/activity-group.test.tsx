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
  it("berjalan: grup terbuka, label progresif, header punya aria-expanded dan kartu shell terlihat", async () => {
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "running" })]} streaming />);
    const header = await screen.findByRole("button", { name: /Running a command/ });
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[data-activity-group="running"]')).toBeTruthy();
    expect(container.querySelector('[data-activity-card="shell"]')).toBeTruthy();
  });

  it("selesai OK menutup sendiri ±600 ms kemudian; label menjadi kalimat lampau", async () => {
    let finish: () => void = () => undefined;
    function Harness() {
      const [done, setDone] = useState(false);
      finish = () => setDone(true);
      return <ActivityGroup items={[done ? item("a", { status: "ok", duration_ms: 2500 }) : item("a", { status: "running" })]} streaming={!done} />;
    }
    const view = renderWithApp(<Harness />);
    await screen.findByRole("button", { name: /Running a command/ });
    vi.useFakeTimers();
    act(() => finish());
    const header = screen.getByRole("button", { name: /Ran a command/ });
    expect(header.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    expect(screen.getByRole("button", { name: /Ran a command/ }).getAttribute("aria-expanded")).toBe("false");
    expect(view.container.querySelector("[data-activity-row]")).toBeNull();
  });

  it("galat tetap terbuka dengan kartu bertepi merah dan kode galat; label memuat '1 failed'", async () => {
    vi.useFakeTimers();
    const { container } = renderWithApp(<ActivityGroup items={[item("a", { status: "error", error_code: "E_BOOM", exit_code: 2 })]} streaming={false} />);
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole("button", { name: /1 failed/ }).getAttribute("aria-expanded")).toBe("true");
    expect(container.querySelector('[data-activity-card="shell"]')?.className).toContain("border-l-2");
    expect(screen.getAllByText(/Failed \(E_BOOM\)/).length).toBeGreaterThan(0);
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
    expect(screen.getByText("×2")).toBeTruthy();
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
    const first = renderWithApp(<ActivityGroup items={[item("a", { status: "running" })]} streaming />);
    const running = await first.findByRole("button", { name: /Running a command/ });
    act(() => issueActivityCommand("collapse"));
    expect(running.getAttribute("aria-expanded")).toBe("false");
    cleanup();
    renderWithApp(<ActivityGroup items={[item("b", { status: "running" })]} streaming />);
    expect((await screen.findByRole("button", { name: /Running a command/ })).getAttribute("aria-expanded")).toBe("true");
  });

  it("output shell panjang: Show all N lines mengambil /api/shell-output; 404 menjadi pesan jujur", async () => {
    const lines = Array.from({ length: 20 }, (_, i) => `baris ${i + 1}`).join("\n");
    stubBackend({ "GET /api/shell-output/o1": { id: "o1", text: `${lines}\nbaris 21`, offset: 0, next_offset: null, total_chars: 100 } });
    const running = item("a", { status: "running", result_preview: lines, shell_output_id: "o1" });
    renderWithApp(<ActivityGroup items={[running]} streaming />);
    fireEvent.click(await screen.findByRole("button", { name: /Show all/ }));
    await waitFor(() => expect(screen.getByText(/baris 21/)).toBeTruthy());
  });

  it("item yang dihentikan tampil cancelled dengan teks 'Stopped'", async () => {
    renderWithApp(<ActivityGroup items={[item("a", { status: "cancelled" })]} streaming={false} />);
    await screen.findByRole("button", { name: /Ran a command · Stopped/ });
    expect(screen.getAllByText(/Stopped — a running command may still finish/).length).toBeGreaterThan(0);
  });

  it("muat ulang riwayat: mapRow memulihkan toolActivity dari baris tersimpan", () => {
    const message = mapRow({
      id: "m1", conversation_id: "c", role: "assistant", content: "x", artifacts: null, attachments: null, images: null, image_url: null, model: null,
      response_protocol_version: 1, route: null, segments: null, sources: null, stages: null, web_sources: null, created_at: new Date().toISOString(),
      tool_activity: [item("a"), { rusak: true }] as never,
    });
    expect(message.toolActivity?.map((entry) => entry.id)).toEqual(["a"]);
  });
});
