// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatArtifactAction } from "@/components/chat-artifact-action";

/** 25b.8: kartu aksi berbingkai ChatBlock; yang dikirim ke backend tidak berubah. */
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

const op = (id: string, kind: string, summary: string) => ({ id, kind, resource: "task", summary, payload: { title: summary } });
const THREE = [op("a", "create", "Buy milk"), op("b", "update", "Move meeting"), op("c", "delete", "Old note")];

type Decision = { id: string; decision: string; payload_override?: Record<string, unknown> };

function setup(operations = THREE, respond?: (d: Decision[]) => { ok: boolean; results?: Array<{ id: string; status: string; detail?: string }> }) {
  const onSubmit = vi.fn(async (decisions: Decision[]) =>
    respond
      ? respond(decisions)
      : { ok: true, results: decisions.map((d) => ({ id: d.id, status: d.decision === "approve" ? "applied" : "rejected" })) },
  );
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ChatArtifactAction artifact={{ operations }} onSubmit={onSubmit} />
    </QueryClientProvider>,
  );
  const row = (id: string) => within(view.container.querySelector<HTMLElement>(`[data-action-row="${id}"]`)!);
  return { ...view, onSubmit, row, sent: () => onSubmit.mock.calls.map((call) => call[0]) };
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

describe("ChatArtifactAction (25b.8)", () => {
  it("keadaan menunggu: kepala, badge, Edit per baris, kaki Reject all + Approve all", () => {
    const { container, row } = setup();
    expect(screen.getByRole("heading", { name: "Proposed changes" })).toBeTruthy();
    expect(screen.getByText("3 actions")).toBeTruthy();
    expect(container.querySelector('[data-chat-block="action"]')!.className).toContain("bg-card");
    expect(row("c").getByText("Delete").className).toContain("text-destructive-text");
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
    expect(container.querySelectorAll('[data-variant="primary"]')).toHaveLength(1);
  });

  it("Approve all mengirim semua operasi tertunda; status per baris", async () => {
    const { row, sent } = setup();
    click("Approve all");
    click("Yes, delete");
    await waitFor(() => expect(row("a").getByText("✓ Created")).toBeTruthy());
    expect(row("b").getByText("✓ Updated")).toBeTruthy();
    expect(row("c").getByText("✓ Applied")).toBeTruthy();
    expect(sent()).toEqual([["a", "b", "c"].map((id) => ({ id, decision: "approve", payload_override: undefined }))]);
    expect(screen.queryByRole("button", { name: "Approve all" })).toBeNull();
  });

  it("Reject all mengirim reject tanpa payload_override, juga setelah menyunting", async () => {
    const { sent } = setup();
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
    fireEvent.change(screen.getByRole("textbox", { name: "Title" }), { target: { value: "Buy oat milk" } });
    click("Done editing");
    click("Reject all");
    await waitFor(() => expect(screen.getAllByText("Cancelled")).toHaveLength(3));
    expect(sent()).toEqual([["a", "b", "c"].map((id) => ({ id, decision: "reject", payload_override: undefined }))]);
  });

  it("menyunting: hanya Done editing; Approve all terkunci lalu mengirim override", async () => {
    const { row, sent } = setup();
    fireEvent.click(row("a").getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("button", { name: "Approve all" })).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByRole("textbox", { name: "Detail (optional)" }), { target: { value: "2 liters" } });
    expect(row("a").queryByRole("button", { name: "Approve" })).toBeNull();
    expect(row("a").queryByRole("button", { name: "Reject" })).toBeNull();
    fireEvent.click(row("a").getByRole("button", { name: "Done editing" }));
    click("Approve all");
    click("Yes, delete");
    await waitFor(() => expect(row("a").getByText("✓ Created")).toBeTruthy());
    expect(sent()[0]![0]).toEqual({ id: "a", decision: "approve", payload_override: { detail: "2 liters" } });
  });

  it("subjudul kategori · tenggat (en-US); tanpa keduanya tidak ada subjudul", () => {
    const year = new Date().getFullYear() + 2;
    const due = new Date(year, 10, 17, 12).toISOString();
    const withMeta = { ...op("a", "create", "Buy milk"), payload: { title: "Buy milk", category: "pekerjaan", due_at: due } };
    setup([withMeta, op("b", "update", "Move meeting")]);
    const subtitles = () => [...document.querySelectorAll("[data-action-subtitle]")].map((e) => e.textContent);
    expect(subtitles()).toEqual([`Work · due Nov 17, ${year}`]);
  });

  it("satu operasi hapus: Approve all meminta konfirmasi dulu", async () => {
    const { row, sent } = setup([op("c", "delete", "Old note")]);
    expect(screen.getByText("1 action")).toBeTruthy();
    click("Approve all");
    expect(screen.getByText("Delete for sure?")).toBeTruthy();
    click("Cancel");
    expect(screen.queryByText("Delete for sure?")).toBeNull();
    expect(sent()).toHaveLength(0);
    click("Approve all");
    click("Yes, delete");
    await waitFor(() => expect(row("c").getByText("✓ Applied")).toBeTruthy());
    expect(sent()).toEqual([[{ id: "c", decision: "approve", payload_override: undefined }]]);
  });

  it("Approve all tanpa hapus langsung mengirim", async () => {
    const { sent } = setup(THREE.slice(0, 2));
    click("Approve all");
    expect(screen.queryByText("Delete for sure?")).toBeNull();
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]!.map((d) => d.decision)).toEqual(["approve", "approve"]);
  });

  it("Approve all memuat hapus: konfirmasi di kaki; Cancel tidak mengirim, Yes menerapkan semua", async () => {
    const { container, row, sent } = setup();
    click("Approve all");
    expect(container.querySelector("[data-delete-confirm]")!.closest("[data-action-row]")).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve all" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject all" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    click("Cancel");
    expect(screen.queryByText("Delete for sure?")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Approve all" }));
    expect(sent()).toHaveLength(0);
    click("Approve all");
    fireEvent.click(row("a").getByRole("button", { name: "Edit" }));
    expect(screen.queryByText("Delete for sure?")).toBeNull();
    click("Done editing");
    click("Approve all");
    click("Yes, delete");
    await waitFor(() => expect(row("c").getByText("✓ Applied")).toBeTruthy());
    expect(sent()).toEqual([["a", "b", "c"].map((id) => ({ id, decision: "approve", payload_override: undefined }))]);
  });

  it("gagal per operasi menampilkan detail; respons gagal menampilkan galat di kaki", async () => {
    const { row } = setup(THREE, (d) => ({ ok: true, results: d.map((item) => ({ id: item.id, status: "failed", detail: "Task not found" })) }));
    click("Approve all");
    click("Yes, delete");
    await waitFor(() => expect(row("b").getByText("Task not found").className).toContain("text-destructive-text"));
    cleanup();
    setup(THREE, () => ({ ok: false }));
    click("Reject all");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Failed to send decision, try again."));
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(3);
  });
});
