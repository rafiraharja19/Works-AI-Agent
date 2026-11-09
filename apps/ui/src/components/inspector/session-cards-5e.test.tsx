// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackgroundTasksCard, formatDuration } from "@/components/inspector/background-tasks-card";
import { FilesCard } from "@/components/inspector/files-card";
import { ChatFileChanges } from "@/components/chat-file-changes";
import type { ChatMessage } from "@/lib/chat-store";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(cleanup);

const run = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  kind: "bg",
  title: `Task ${id}`,
  status: "running",
  conversation_id: null,
  source_conversation_id: "c1",
  error: null,
  created_at: "2026-11-02T00:00:00Z",
  finished_at: null,
  seen_at: null,
  ...extra,
});

describe("formatDuration", () => {
  const base = { created_at: "2026-11-02T00:00:00Z", finished_at: null } as const;
  const at = (ms: number) => Date.parse(base.created_at) + ms;
  it("detik, menit, lalu jam; berhenti di finished_at", () => {
    expect(formatDuration({ ...base } as never, at(45_000))).toBe("45s");
    expect(formatDuration({ ...base } as never, at(9 * 60_000 + 5_000))).toBe("9m");
    expect(formatDuration({ ...base } as never, at(65 * 60_000))).toBe("1h 5m");
    expect(formatDuration({ ...base, finished_at: "2026-11-02T00:02:00Z" } as never, at(9 * 60_000))).toBe("2m");
  });
});

describe("BackgroundTasksCard", () => {
  it("menampilkan hanya tugas dari percakapan ini dan Stop memanggil cancel", async () => {
    const calls = stubBackend({
      "GET /api/background": { runs: [run("a"), run("b", { source_conversation_id: "lain" }), run("c", { status: "completed" })], max_active: 3 },
      "POST /api/background/a/cancel": run("a", { status: "cancelled" }),
    });
    renderWithApp(<BackgroundTasksCard conversationId="c1" />, "/chat");
    expect(await screen.findByText("Task a")).toBeTruthy();
    expect(screen.queryByText("Task b")).toBeNull();
    expect(screen.getByText("1 finished")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop Task a" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/background/a/cancel")).toBe(true));
  });

  it("giliran terpindah (conversation_id = source) berlabel Moved turn; /bg biasa tidak", async () => {
    stubBackend({ "GET /api/background": { runs: [run("m", { conversation_id: "c1" }), run("n", { conversation_id: "lain" })], max_active: 3 } });
    renderWithApp(<BackgroundTasksCard conversationId="c1" />, "/chat");
    expect(await screen.findByText("Moved turn · Running")).toBeTruthy();
    expect(screen.getAllByText("Running")).toHaveLength(1);
  });

  it("disembunyikan tanpa tugas untuk percakapan ini", async () => {
    stubBackend({ "GET /api/background": { runs: [run("b", { source_conversation_id: "lain" })], max_active: 3 } });
    renderWithApp(<BackgroundTasksCard conversationId="c1" />, "/chat");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("region", { name: "Background tasks" })).toBeNull();
  });
});

describe("kartu Changes", () => {
  it("varian card menampilkan ringkasan dan tombol View changes yang membuka dialog", async () => {
    stubBackend({
      "GET /api/checkpoints": {
        turns: [{ id: "t1", created_at: "2026-11-02T00:00:00.000000+00:00", tools: ["edit"], files: [{ id: 1, path: "d:\\k\\a.txt", existed: true, tool: "edit", size: 4, status: "changed" }] }],
      },
    });
    renderWithApp(<ChatFileChanges variant="card" conversationId="c1" pending={false} />, "/chat");
    expect(await screen.findByRole("region", { name: "Changes" })).toBeTruthy();
    expect(screen.getByText("1 file")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View changes" }));
    expect(await screen.findByRole("dialog", { name: /File changes/ })).toBeTruthy();
  });
});

describe("FilesCard", () => {
  const messages = [{ id: "m1", role: "user", text: "hai", fileNames: ["a.pdf"] }] as unknown as ChatMessage[];

  it("kartu bernama Files dengan hitungan dan judul grup sentence case", async () => {
    renderWithApp(<FilesCard messages={messages} entries={[]} onOpenArtifact={() => undefined} />, "/chat");
    expect(await screen.findByRole("region", { name: "Files" })).toBeTruthy();
    expect(screen.getByText("a.pdf")).toBeTruthy();
  });

  it("baris berkas: klik kanan membuka menu Unduh + Lompat ke pesan; tanpa fileId hanya Lompat", async () => {
    const jump = vi.fn();
    const withFile = [{ id: "m1", role: "user", text: "hai", attachments: [{ name: "a.pdf", mimeType: "application/pdf", size: 2048, fileId: "f1" }] }, { id: "m2", role: "user", text: "x", fileNames: ["b.txt"] }] as unknown as ChatMessage[];
    renderWithApp(<FilesCard messages={withFile} entries={[]} onOpenArtifact={() => undefined} onJumpToMessage={jump} />, "/chat");
    expect(await screen.findByText(/2(.0)? KB/)).toBeTruthy();
    fireEvent.contextMenu(screen.getByRole("button", { name: /a\.pdf/ }));
    expect(await screen.findByRole("menuitem", { name: "Download file" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Jump to message" }));
    expect(jump).toHaveBeenCalledWith("m1");
    expect(screen.queryByRole("button", { name: /b\.txt/ })).toBeNull();
  });
});
