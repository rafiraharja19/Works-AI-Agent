// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatFileChanges } from "@/components/chat-file-changes";
import { ConfirmHost } from "@/lib/confirm";
import * as filePreview from "@/lib/file-preview";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(cleanup);

const file = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  path: `d:\\kerja\\${name}`,
  existed: true,
  tool: "write_file",
  size: 4,
  status: "changed",
  ...extra,
});

const TURNS = {
  turns: [
    {
      id: "t2",
      created_at: "2026-10-24T05:10:00.000000+00:00",
      tools: ["edit"],
      files: [file(7, "c.txt")],
    },
    {
      id: "t1",
      created_at: "2026-10-24T05:00:00.000000+00:00",
      tools: ["write_file", "edit"],
      files: [file(1, "a.txt"), file(2, "b.txt", { existed: false }), file(3, "same.txt", { status: "unchanged" }), file(4, "huge.bin", { status: "unavailable", reason: "no_copy" })],
    },
  ],
};

const DIFF = "--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-lebih baru\n+lama\n";

function mount(handlers: Record<string, unknown> = {}, props: { conversationId?: string | null } = {}) {
  const calls = stubBackend({
    "GET /api/checkpoints": TURNS,
    "GET /api/checkpoints/1/diff": { diff: DIFF, binary: false, truncated: false },
    "GET /api/checkpoints/2/diff": { diff: null, binary: true, truncated: false },
    "POST /api/checkpoints/restore": { restored: [{ id: 1, path: "d:\\kerja\\a.txt", action: "restored" }], skipped: [] },
    ...handlers,
  });
  renderWithApp(
    <>
      <ChatFileChanges conversationId={props.conversationId === undefined ? "c1" : props.conversationId} pending={false} />
      <ConfirmHost />
    </>,
    "/chat",
  );
  return calls;
}

const openDialog = async () => {
  fireEvent.click(await screen.findByRole("button", { name: /File changes/ }));
  return screen.findByRole("dialog", { name: /File changes/ });
};

describe("ChatFileChanges", () => {
  it("renders nothing without a conversation or without any changes", async () => {
    const calls = mount({ "GET /api/checkpoints": { turns: [] } }, { conversationId: null });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("button", { name: /File changes/ })).toBeNull();
    expect(calls.filter((call) => call.key === "GET /api/checkpoints")).toHaveLength(0);
  });

  it("is hidden when the conversation has no checkpoints", async () => {
    mount({ "GET /api/checkpoints": { turns: [] } });
    await waitFor(() => expect(screen.queryByRole("button", { name: /File changes/ })).toBeNull());
  });

  it("lists the turns newest first with each file, its status, and the shell caveat", async () => {
    mount();
    const dialog = await openDialog();
    const turns = within(dialog).getAllByRole("group", { name: /Turn/ });
    expect(turns).toHaveLength(2);
    expect(within(turns[0]!).getByText("c.txt")).toBeTruthy();
    expect(within(turns[1]!).getByText("a.txt")).toBeTruthy();
    expect(within(turns[1]!).getByText("New file")).toBeTruthy();
    expect(within(turns[1]!).getByText("Same as before")).toBeTruthy();
    expect(within(turns[1]!).getByText(/too large to back up/i)).toBeTruthy();
    expect(within(dialog).getByText(/shell commands outside your allowed folders can't be undone/i)).toBeTruthy();
  });

  it("only offers Restore for files that can be restored", async () => {
    mount();
    const dialog = await openDialog();
    const turn = within(dialog).getAllByRole("group", { name: /Turn/ })[1]!;
    expect(within(turn).getAllByRole("button", { name: /^Restore / })).toHaveLength(2); // a.txt dan b.txt
    expect(within(turn).queryByRole("button", { name: "Restore same.txt" })).toBeNull();
    expect(within(turn).queryByRole("button", { name: "Restore huge.bin" })).toBeNull();
  });

  it("shows a colored diff on demand and says when a file is binary", async () => {
    mount();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Show diff for a.txt" }));
    const diff = await within(dialog).findByRole("group", { name: "Proposed changes" });
    expect(within(diff).getByText("lebih baru")).toBeTruthy();
    expect(within(diff).getByText("lama")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Show diff for b.txt" }));
    expect(await within(dialog).findByText(/No preview for binary files/)).toBeTruthy();
  });

  it("restores one file only after a specific confirmation", async () => {
    const calls = mount();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore a.txt" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByRole("heading", { name: "Restore this file?" })).toBeTruthy();
    fireEvent.click(within(confirm).getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/checkpoints/restore")?.body).toEqual({ checkpoint_ids: [1] }));
  });

  it("does nothing when the confirmation is cancelled", async () => {
    const calls = mount();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore a.txt" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(calls.some((call) => call.key === "POST /api/checkpoints/restore")).toBe(false);
  });

  it("rolls back a whole turn with the ids of its restorable files only", async () => {
    const calls = mount();
    const dialog = await openDialog();
    const turn = within(dialog).getAllByRole("group", { name: /Turn/ })[1]!;
    fireEvent.click(within(turn).getByRole("button", { name: "Roll back turn" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByRole("heading", { name: "Roll back this turn?" })).toBeTruthy();
    fireEvent.click(within(confirm).getByRole("button", { name: "Roll back" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/checkpoints/restore")?.body).toEqual({ checkpoint_ids: [1, 2] }));
  });

  it("refetches the list after a restore", async () => {
    const calls = mount();
    const dialog = await openDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore a.txt" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Restore" }));
    await waitFor(() => expect(calls.filter((call) => call.key === "GET /api/checkpoints").length).toBeGreaterThanOrEqual(2));
  });

  it("di desktop, klik berkas di kartu membuka tab sementara di Changes, bukan modal (34.18c)", async () => {
    const modal = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    const inTab = vi.spyOn(filePreview, "openFileInTab").mockImplementation(() => {});
    window.works = { desktop: { files: {} } as never };
    try {
      stubBackend({ "GET /api/checkpoints": TURNS, "GET /api/checkpoints/1/diff": { diff: DIFF, binary: false, truncated: false } });
      renderWithApp(<ChatFileChanges variant="card" conversationId="c1" pending={false} />, "/chat");
      fireEvent.click(await screen.findByRole("button", { name: /Changes/ }));
      fireEvent.click(await screen.findByRole("button", { name: /a\.txt/ }));
      expect(inTab).toHaveBeenCalledWith("d:\\kerja\\a.txt", { preview: true, changes: true, conversationId: "c1" });
      expect(modal).not.toHaveBeenCalled();
    } finally {
      delete window.works;
      modal.mockRestore();
      inTab.mockRestore();
    }
  });

  it("card variant renders inline file rows with +/−, opens modal 25c.4 via openFilePreview, and Undo all restores", async () => {
    const openSpy = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    try {
      const calls = stubBackend({
        "GET /api/checkpoints": TURNS,
        "GET /api/checkpoints/7/diff": { diff: "--- a/c.txt\n+++ b/c.txt\n@@ -1,2 +1 @@\n-baris1\n-baris2\n+lama\n", binary: false, truncated: false },
        "GET /api/checkpoints/1/diff": { diff: DIFF, binary: false, truncated: false },
        "GET /api/checkpoints/2/diff": { diff: null, binary: true, truncated: false },
        "POST /api/checkpoints/restore": { restored: [{ id: 7, path: "d:\\kerja\\c.txt", action: "restored" }], skipped: [] },
      });
      renderWithApp(
        <>
          <ChatFileChanges variant="card" conversationId="c1" pending={false} />
          <ConfirmHost />
        </>,
        "/chat",
      );
      const card = await screen.findByRole("region", { name: "Changes" });
      fireEvent.click(within(card).getByRole("button", { name: /Changes/ }));
      expect(await within(card).findByText("c.txt")).toBeTruthy();
      expect(within(card).getByText("b.txt")).toBeTruthy();
      expect(within(card).getByText("New")).toBeTruthy();
      expect(await within(card).findByText("+3")).toBeTruthy();
      expect(within(card).getByText("−2")).toBeTruthy();
      fireEvent.click(within(card).getByRole("button", { name: /c\.txt/ }));
      await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole("dialog", { name: /File changes/ })).toBeNull();
      fireEvent.click(within(card).getByRole("button", { name: "Undo all" }));
      const confirm = await screen.findByRole("alertdialog");
      fireEvent.click(within(confirm).getByRole("button", { name: "Roll back" }));
      await waitFor(() => expect(calls.find((call) => call.key === "POST /api/checkpoints/restore")?.body).toEqual({ checkpoint_ids: [7, 1, 2] }));
    } finally {
      openSpy.mockRestore();
    }
  });
});
