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

  it("menyunting: Approve all terkunci; Approve di baris mengirim satu operasi beserta override", async () => {
    const { row, sent } = setup();
    fireEvent.click(row("a").getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("button", { name: "Approve all" })).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByRole("textbox", { name: "Detail (optional)" }), { target: { value: "2 liters" } });
    fireEvent.click(row("a").getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(row("a").getByText("✓ Created")).toBeTruthy());
    expect(sent()).toEqual([[{ id: "a", decision: "approve", payload_override: { detail: "2 liters" } }]]);
  });

  it("hapus per operasi tetap meminta konfirmasi", async () => {
    const { row, sent } = setup();
    fireEvent.click(row("c").getByRole("button", { name: "Edit" }));
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(row("c").getByRole("button", { name: "Approve" }));
    expect(row("c").getByText("Delete for sure?")).toBeTruthy();
    expect(sent()).toHaveLength(0);
    click("Cancel");
    expect(screen.queryByText("Delete for sure?")).toBeNull();
    fireEvent.click(row("c").getByRole("button", { name: "Edit" }));
    fireEvent.click(row("c").getByRole("button", { name: "Approve" }));
    click("Yes, delete");
    await waitFor(() => expect(row("c").getByText("✓ Applied")).toBeTruthy());
    expect(sent()).toEqual([[{ id: "c", decision: "approve", payload_override: undefined }]]);
  });

  it("satu operasi hapus: Approve all meminta konfirmasi dulu", () => {
    const { sent } = setup([op("c", "delete", "Old note")]);
    expect(screen.getByText("1 action")).toBeTruthy();
    click("Approve all");
    expect(screen.getByText("Delete for sure?")).toBeTruthy();
    expect(sent()).toHaveLength(0);
  });

  it("gagal per operasi menampilkan detail; respons gagal menampilkan galat di kaki", async () => {
    const { row } = setup(THREE, (d) => ({ ok: true, results: d.map((item) => ({ id: item.id, status: "failed", detail: "Task not found" })) }));
    click("Approve all");
    await waitFor(() => expect(row("b").getByText("Task not found").className).toContain("text-destructive-text"));
    cleanup();
    setup(THREE, () => ({ ok: false }));
    click("Reject all");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Failed to send decision, try again."));
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(3);
  });
});
