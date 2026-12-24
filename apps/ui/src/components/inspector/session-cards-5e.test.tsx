// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BackgroundTasksCard, formatDuration, formatProcessDuration } from "@/components/inspector/background-tasks-card";
import { FilesCard } from "@/components/inspector/files-card";
import type { GoogleSettingsStatus } from "@/components/settings/google-section";
import { ChatFileChanges } from "@/components/chat-file-changes";
import { ConfirmHost } from "@/lib/confirm";
import * as conversationsLib from "@/lib/conversations";
import * as filePreview from "@/lib/file-preview";
import { resetGoogleStatusForTests, setGoogleStatus } from "@/lib/files/google/status";
import { driveSink } from "@/lib/files/sinks/drive";
import type { ChatMessage } from "@/lib/chat-store";
import { createDefaultWorkspaceLayout, getActiveTab, getWorkspaceLayout, resetWorkspaceStore } from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  resetGoogleStatusForTests();
  vi.restoreAllMocks();
});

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

describe("formatProcessDuration", () => {
  it("memformat detik epoch ke detik, menit, dan jam; berhenti di finished_at", () => {
    const startSec = 1_762_041_600;
    expect(formatProcessDuration({ started_at: startSec, finished_at: null }, (startSec + 42) * 1000)).toBe("42s");
    expect(formatProcessDuration({ started_at: startSec, finished_at: null }, (startSec + 5 * 60 + 12) * 1000)).toBe("5m");
    expect(formatProcessDuration({ started_at: startSec, finished_at: null }, (startSec + 70 * 60) * 1000)).toBe("1h 10m");
    expect(formatProcessDuration({ started_at: startSec, finished_at: startSec + 90 }, (startSec + 600) * 1000)).toBe("1m");
  });
});

describe("BackgroundTasksCard", () => {
  it("menampilkan hanya tugas dari percakapan ini dan Stop memanggil cancel", async () => {
    const calls = stubBackend({
      "GET /api/background": { runs: [run("a"), run("b", { source_conversation_id: "lain" }), run("c", { status: "completed" })], max_active: 3 },
      "GET /api/background/processes": { processes: [] },
      "POST /api/background/a/cancel": run("a", { status: "cancelled" }),
    });
    renderWithApp(<BackgroundTasksCard conversationId="c1" />, "/chat");
    expect(await screen.findByText("Task a")).toBeTruthy();
    expect(screen.queryByText("Task b")).toBeNull();
    expect(screen.getByText("1 finished")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop Task a" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/background/a/cancel")).toBe(true));
  });

  it("menampilkan proses run_shell latar (perintah, waktu jalan, Stop) dan menghilang saat selesai (25c.6)", async () => {
    let running = true;
    const calls = stubBackend({
      "GET /api/background": { runs: [], max_active: 3 },
      "GET /api/background/processes": () => ({
        processes: [
          {
            id: "p7",
            command: "python -m http.server 8000",
            label: "python",
            status: running ? "running" : "stopped",
            exit_code: running ? null : 0,
            started_at: Date.now() / 1000 - 15,
            finished_at: running ? null : Date.now() / 1000,
          },
        ],
      }),
      "POST /api/background/processes/p7/stop": () => {
        running = false;
        return {
          id: "p7",
          command: "python -m http.server 8000",
          label: "python",
          status: "stopped",
          exit_code: 0,
          started_at: Date.now() / 1000 - 15,
          finished_at: Date.now() / 1000,
        };
      },
    });
    renderWithApp(<BackgroundTasksCard conversationId="c1" />, "/chat");
    expect(await screen.findByRole("region", { name: "Background tasks" })).toBeTruthy();
    expect(screen.getByText("1 running")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Background tasks/ }));
    expect(await screen.findByText("python -m http.server 8000")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop python -m http.server 8000" }));
    await waitFor(() =>
      expect(
        calls.some(
          (call) =>
            call.key === "POST /api/background/processes/p7/stop" &&
            (call.body as { conversation_id?: string })?.conversation_id === "c1",
        ),
      ).toBe(true),
    );
    await waitFor(() => expect(screen.queryByRole("region", { name: "Background tasks" })).toBeNull());
  });

  it("giliran terpindah (conversation_id = source) berlabel Moved turn; /bg biasa tidak", async () => {
    stubBackend({
      "GET /api/background": { runs: [run("m", { conversation_id: "c1" }), run("n", { conversation_id: "lain" })], max_active: 3 },
      "GET /api/background/processes": { processes: [] },
    });
    renderWithApp(<BackgroundTasksCard conversationId="c1" />, "/chat");
    expect(await screen.findByText("Moved turn · Running")).toBeTruthy();
    expect(screen.getAllByText("Running")).toHaveLength(1);
  });

  it("disembunyikan tanpa tugas untuk percakapan ini", async () => {
    stubBackend({
      "GET /api/background": { runs: [run("b", { source_conversation_id: "lain" })], max_active: 3 },
      "GET /api/background/processes": { processes: [] },
    });
    renderWithApp(<BackgroundTasksCard conversationId="c1" />, "/chat");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("region", { name: "Background tasks" })).toBeNull();
  });
});

describe("kartu Changes", () => {
  it("varian card menampilkan daftar berkas inline +/−, Undo all, dan klik berkas membuka modal 25c.4 tanpa dialog lama", async () => {
    const openSpy = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    try {
      stubBackend({
        "GET /api/checkpoints": {
          turns: [
            {
              id: "t1",
              created_at: "2026-11-02T00:00:00.000000+00:00",
              tools: ["write_file", "edit"],
              files: [
                { id: 1, path: "d:\\k\\kalkulator.py", existed: false, tool: "write_file", size: 6144, status: "changed" },
                { id: 2, path: "d:\\k\\README.md", existed: true, tool: "edit", size: 1024, status: "changed" },
              ],
            },
          ],
        },
        "GET /api/checkpoints/1/diff": { diff: "--- a/kalkulator.py\n+++ b/kalkulator.py\n@@ -1,2 +0,0 @@\n-line1\n-line2\n", binary: false, truncated: false },
        "GET /api/checkpoints/2/diff": { diff: "--- a/README.md\n+++ b/README.md\n@@ -1 +1 @@\n-baru\n+lama\n", binary: false, truncated: false },
      });
      renderWithApp(
        <>
          <ChatFileChanges variant="card" conversationId="c1" pending={false} />
          <ConfirmHost />
        </>,
        "/chat",
      );
      expect(await screen.findByRole("region", { name: "Changes" })).toBeTruthy();
      expect(screen.getByText("2 files")).toBeTruthy();
      expect(screen.queryByRole("button", { name: "View changes" })).toBeNull();
      // Buka kartu Changes untuk melihat daftar berkas inline
      fireEvent.click(screen.getByRole("button", { name: /Changes/ }));
      expect(await screen.findByText("kalkulator.py")).toBeTruthy();
      expect(screen.getByText("README.md")).toBeTruthy();
      expect(screen.getByText("New")).toBeTruthy();
      expect(await screen.findByText("+3")).toBeTruthy();
      expect(screen.getAllByText("−1").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByRole("button", { name: "Undo all" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /README\.md/ }));
      await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole("dialog", { name: /File changes/ })).toBeNull();
    } finally {
      openSpy.mockRestore();
    }
  });
});

describe("FilesCard", () => {
  const messages = [{ id: "m1", role: "user", text: "hai", fileNames: ["a.pdf"] }] as unknown as ChatMessage[];

  it("kartu bernama Files dengan hitungan dan judul grup sentence case", async () => {
    renderWithApp(<FilesCard messages={messages} entries={[]} onOpenArtifact={() => undefined} />, "/chat");
    expect(await screen.findByRole("region", { name: "Files" })).toBeTruthy();
    expect(screen.getByText("a.pdf")).toBeTruthy();
  });

  it("pesan bot yang sedang streaming tidak lagi tampil sebagai Processing di Files (25c.6)", async () => {
    const streamingOnly = [{ id: "b1", role: "bot", text: "Menjalankan server...", streaming: true }] as unknown as ChatMessage[];
    renderWithApp(<FilesCard messages={streamingOnly} entries={[]} onOpenArtifact={() => undefined} />, "/chat");
    expect(screen.queryByRole("region", { name: "Files" })).toBeNull();
    expect(screen.queryByText(/Processing/i)).toBeNull();

    cleanup();
    const mixed = [
      { id: "m1", role: "user", text: "hai", fileNames: ["a.pdf"] },
      { id: "b1", role: "bot", text: "Menjalankan server...", streaming: true },
    ] as unknown as ChatMessage[];
    renderWithApp(<FilesCard messages={mixed} entries={[]} onOpenArtifact={() => undefined} />, "/chat");
    expect(await screen.findByRole("region", { name: "Files" })).toBeTruthy();
    expect(screen.queryByText(/Processing/i)).toBeNull();
    expect(screen.getByText("a.pdf")).toBeTruthy();
  });

  it("baris berkas: klik kanan membuka menu Unduh + Lompat ke pesan; tanpa fileId hanya Lompat", async () => {
    const jump = vi.fn();
    const withFile = [{ id: "m1", role: "user", text: "hai", attachments: [{ name: "a.pdf", mimeType: "application/pdf", size: 2048, fileId: "f1" }] }, { id: "m2", role: "user", text: "x", fileNames: ["b.txt"] }] as unknown as ChatMessage[];
    renderWithApp(<FilesCard messages={withFile} entries={[]} onOpenArtifact={() => undefined} onJumpToMessage={jump} />, "/chat");
    expect(await screen.findByText(/2(.0)? KB/)).toBeTruthy();
    fireEvent.contextMenu(screen.getByRole("button", { name: /a\.pdf/ }));
    expect(await screen.findByRole("menuitem", { name: "Download" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Jump to message" }));
    expect(jump).toHaveBeenCalledWith("m1");
    expect(screen.queryByRole("button", { name: /b\.txt/ })).toBeNull();
  });

  it("dengan Drive terkonfigurasi, baris berkas menampilkan Save to Google Drive lewat SaveMenuItems", async () => {
    setGoogleStatus({ drive: { configured: true, connected: true, save_folder: { id: "f1", name: "Work" } } } as unknown as GoogleSettingsStatus);
    const driveSave = vi.spyOn(driveSink, "save").mockResolvedValue({ ok: true, url: "https://example.test/a", folderName: "Work" });
    vi.spyOn(driveSink, "available").mockReturnValue(true);
    vi.spyOn(conversationsLib, "downloadChatFile").mockResolvedValue({ blob: new Blob(["pdf"]) });
    const withFile = [{ id: "m1", role: "user", text: "hai", attachments: [{ name: "a.pdf", mimeType: "application/pdf", size: 2048, fileId: "f1" }] }] as unknown as ChatMessage[];
    renderWithApp(<FilesCard messages={withFile} entries={[]} onOpenArtifact={() => undefined} />, "/chat");
    fireEvent.contextMenu(await screen.findByRole("button", { name: /a\.pdf/ }));
    expect(await screen.findByText("Work")).toBeTruthy();
    fireEvent.click(screen.getByText("Save to Google Drive"));
    await waitFor(() => expect(driveSave).toHaveBeenCalledTimes(1));
    expect(driveSave.mock.calls[0]?.[1]).toBe("a.pdf");
    resetGoogleStatusForTests();
  });

  it("berkas buatan AI dengan jalur disk membuka tab sementara di desktop (34.18c)", async () => {
    const openSpy = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    const tabSpy = vi.spyOn(filePreview, "openFileInTab");
    resetWorkspaceStore(createDefaultWorkspaceLayout());
    (window as unknown as { works?: unknown }).works = { desktop: { files: {} } };
    try {
      stubBackend({
        "GET /api/checkpoints": {
          turns: [
            {
              id: "t1",
              created_at: "2026-11-27T09:00:00Z",
              tools: ["write_file"],
              files: [{ id: 10, path: "d:\\kerja\\kalkulator.py", existed: false, tool: "write_file", size: 6144, status: "changed" }],
            },
          ],
        },
      });
      renderWithApp(<FilesCard conversationId="c1" messages={[]} entries={[]} onOpenArtifact={() => undefined} />, "/chat");
      fireEvent.click(await screen.findByRole("button", { name: /Files/ }));
      fireEvent.click(await screen.findByRole("button", { name: /kalkulator\.py/ }));
      const tab = getActiveTab(getWorkspaceLayout());
      expect([tab?.filePath, tab?.isPreview, tab?.conversationId]).toEqual(["d:\\kerja\\kalkulator.py", true, "c1"]);
      expect(openSpy).not.toHaveBeenCalled();
      expect(tabSpy).toHaveBeenCalledWith("d:\\kerja\\kalkulator.py", { preview: true, changes: true, conversationId: "c1" });
      // Baris yang berkasnya sedang tampil di tab aktif disorot.
      expect(screen.getByRole("button", { name: /kalkulator\.py/ }).parentElement?.className).toContain("bg-accent-soft");
    } finally {
      delete (window as unknown as { works?: unknown }).works;
    }
  });

  it("Created by AI menampilkan berkas existed=false dari checkpointsApi.list, menyegarkan saat giliran selesai, dan membuka modal 25c.4", async () => {
    const openSpy = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    try {
      let turnDone = false;
      stubBackend({
        "GET /api/checkpoints": () =>
          turnDone
            ? {
                turns: [
                  {
                    id: "t1",
                    created_at: "2026-11-27T09:00:00Z",
                    tools: ["write_file"],
                    files: [
                      { id: 10, path: "d:\\kerja\\kalkulator.py", existed: false, tool: "write_file", size: 6144, status: "changed" },
                      { id: 11, path: "d:\\kerja\\lama.txt", existed: true, tool: "edit", size: 120, status: "changed" },
                    ],
                  },
                ],
              }
            : { turns: [] },
      });
      const entries = [
        {
          id: "m2-0",
          messageId: "m2",
          artifact: { type: "file", name: "kalkulator.py", size: 6144, mime_type: "text/x-python", storage_path: "ai-generated/c1/kalkulator.py" },
        },
      ];
      function Harness() {
        const [pending, setPending] = useState(true);
        return (
          <>
            <button type="button" onClick={() => setPending(false)}>
              Finish turn
            </button>
            <FilesCard conversationId="c1" pending={pending} messages={[]} entries={entries} onOpenArtifact={() => undefined} />
          </>
        );
      }
      renderWithApp(<Harness />, "/chat");
      const finishBtn = await screen.findByRole("button", { name: "Finish turn" });
      expect(screen.queryByRole("region", { name: "Files" })).toBeNull();
      // Giliran selesai: pending true -> false memicu refetch otomatis tanpa muat ulang
      turnDone = true;
      fireEvent.click(finishBtn);
      expect(await screen.findByRole("region", { name: "Files" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: /Files/ }));
      expect(await screen.findByText("Created by AI (1)")).toBeTruthy();
      expect(screen.getByText("kalkulator.py")).toBeTruthy();
      expect(screen.queryByText("lama.txt")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: /kalkulator\.py/ }));
      await waitFor(() =>
        expect(openSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            fileId: "ai-generated/c1/kalkulator.py",
            storagePath: "ai-generated/c1/kalkulator.py",
            name: "kalkulator.py",
          }),
        ),
      );
    } finally {
      openSpy.mockRestore();
    }
  });
});
