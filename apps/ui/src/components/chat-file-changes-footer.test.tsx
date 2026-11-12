// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ChatFileChanges } from "@/components/chat-file-changes";
import { ConfirmHost } from "@/lib/confirm";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

const file = (id: number, name: string, extra: Record<string, unknown> = {}) => ({ id, path: `d:/kerja/${name}`, existed: true, tool: "write_file", size: 4, status: "changed", ...extra });
const STARTED = Date.parse("2026-11-03T10:00:00.000Z");
const turnsAt = (iso: string, files = [file(1, "a.txt"), file(2, "b.txt", { existed: false }), file(3, "same.txt", { status: "unchanged" })]) => ({
  turns: [{ id: "t1", created_at: iso, tools: ["write_file"], files }],
});

function mount(turns: unknown, startedAt: number | undefined = STARTED) {
  const calls = stubBackend({ "GET /api/checkpoints": turns, "POST /api/checkpoints/restore": { restored: [], skipped: [] } });
  renderWithApp(
    <>
      <ChatFileChanges variant="footer" conversationId="c1" pending={false} turnStartedAt={startedAt} />
      <ConfirmHost />
    </>,
    "/chat",
  );
  return calls;
}

describe("footer perubahan giliran (14b.9e)", () => {
  it("Changed N files hanya menghitung berkas yang berubah; View changes membuka dialog", async () => {
    mount(turnsAt("2026-11-03T10:00:30.000Z"));
    expect(await screen.findByText("Changed 2 files")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View changes" }));
    expect(await screen.findByRole("dialog", { name: /File changes/ })).toBeTruthy();
  });

  it("Roll back meminta konfirmasi lalu memulihkan id berkas yang berubah saja", async () => {
    const calls = mount(turnsAt("2026-11-03T10:00:30.000Z"));
    fireEvent.click(await screen.findByRole("button", { name: "Roll back" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByRole("heading", { name: "Roll back this turn?" })).toBeTruthy();
    expect(calls.some((call) => call.key === "POST /api/checkpoints/restore")).toBe(false);
    fireEvent.click(within(confirm).getByRole("button", { name: "Roll back" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/checkpoints/restore")?.body).toEqual({ checkpoint_ids: [1, 2] }));
  });

  it("satu berkas memakai kalimat tunggal", async () => {
    mount(turnsAt("2026-11-03T10:00:30.000Z", [file(1, "a.txt")]));
    expect(await screen.findByText("Changed 1 file")).toBeTruthy();
  });

  it("checkpoint dari giliran sebelumnya (sebelum pesan pengguna ini) tidak tampil", async () => {
    mount(turnsAt("2026-11-03T09:00:00.000Z"));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(screen.queryByText(/Changed/)).toBeNull();
  });

  it("giliran tanpa berkas yang berubah tidak menampilkan footer", async () => {
    mount(turnsAt("2026-11-03T10:00:30.000Z", [file(3, "same.txt", { status: "unchanged" })]));
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(screen.queryByText(/Changed/)).toBeNull();
  });
});
