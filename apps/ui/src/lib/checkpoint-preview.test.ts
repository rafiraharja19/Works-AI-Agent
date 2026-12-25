// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatFilePreviewPanel } from "@/components/chat-file-preview-panel";
import { invertRestoreDiff, openCheckpointInPreview } from "@/lib/checkpoint-preview";
import { checkpointsApi, type CheckpointFile } from "@/lib/checkpoints-api";
import * as conversations from "@/lib/conversations";
import { closeFilePreview, isArtifactPreview, isDiffPreview, useFilePreview, type ArtifactEntry } from "@/lib/file-preview";

const writeTextMock = vi.fn().mockResolvedValue(undefined);

function makeFile(overrides: Partial<CheckpointFile> = {}): CheckpointFile {
  return {
    id: 42,
    path: "C:\\Users\\user\\Downloads\\Kalkulator_Advance_Python.pdf",
    existed: false,
    tool: "run_shell",
    size: 1737,
    status: "changed",
    ...overrides,
  };
}

function PreviewHost() {
  const target = useFilePreview();
  if (!target) return null;
  return createElement(ChatFilePreviewPanel, { file: target, onClose: closeFilePreview });
}

beforeEach(() => {
  closeFilePreview();
  if (!URL.createObjectURL) {
    URL.createObjectURL = vi.fn(() => "blob:checkpoint-preview");
  } else {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:checkpoint-preview");
  }
  if (!URL.revokeObjectURL) {
    URL.revokeObjectURL = vi.fn();
  } else {
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  }
  writeTextMock.mockClear();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: writeTextMock },
  });
});

afterEach(() => {
  closeFilePreview();
  cleanup();
  vi.restoreAllMocks();
  delete (window as unknown as { works?: unknown }).works;
});

describe("invertRestoreDiff", () => {
  it("puts the old lines before the new lines in each changed block", () => {
    const raw = ["@@ -1,4 +1,4 @@", " a", "-new1", "-new2", "+old1", "\\ No newline at end of file", " b", "-new3", "+old3"].join("\n");

    expect(invertRestoreDiff(raw).split("\n")).toEqual(["@@ -1,4 +1,4 @@", " a", "-old1", "\\ No newline at end of file", "+new1", "+new2", " b", "-old3", "+new3"]);
  });

  it("inverts hunk header @@ -old +new @@ along with line signs for a new file", () => {
    const raw = [
      "--- a/kalkulator.py",
      "+++ b/kalkulator.py",
      "@@ -1,99 +0,0 @@",
      "-print('hello')",
      "-print('world')",
    ].join("\n");

    expect(invertRestoreDiff(raw)).toBe(
      [
        "--- a/kalkulator.py",
        "+++ b/kalkulator.py",
        "@@ -0,0 +1,99 @@",
        "+print('hello')",
        "+print('world')",
      ].join("\n"),
    );
  });

  it("inverts hunk header with trailing section context and swaps +/− lines while preserving context", () => {
    const raw = [
      "--- a/app.py",
      "+++ b/app.py",
      "@@ -10,5 +12,7 @@ def calc():",
      " unchanged",
      "-added_line",
      "+removed_line",
    ].join("\r\n");

    expect(invertRestoreDiff(raw)).toBe(
      [
        "--- a/app.py",
        "+++ b/app.py",
        "@@ -12,7 +10,5 @@ def calc():",
        " unchanged",
        "-removed_line",
        "+added_line",
      ].join("\n"),
    );
  });
});

describe("openCheckpointInPreview", () => {
  it("opens FilePreviewModal via storagePath when PDF matches a FileArtifact (match !== null) without calling diff", async () => {
    const diffSpy = vi.spyOn(checkpointsApi, "diff");
    const storedSpy = vi.spyOn(conversations, "downloadStoredFile").mockResolvedValue({
      blob: new Blob(["%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF"], { type: "application/pdf" }),
    });
    const cpSpy = vi.spyOn(conversations, "downloadCheckpointFile");

    const entries: ArtifactEntry[] = [
      {
        id: "m1-0",
        messageId: "m1",
        artifact: {
          type: "file",
          name: "Kalkulator_Advance_Python.pdf",
          mime_type: "application/pdf",
          storage_path: "ai-generated/conv-1/abc123.pdf",
          size: 1737,
        },
      },
    ];

    render(createElement(PreviewHost));
    await openCheckpointInPreview(makeFile(), { entries, conversationId: "conv-1" });

    await waitFor(() => {
      expect(screen.getByText("Page 1 / 1")).toBeTruthy();
    });

    expect(diffSpy).not.toHaveBeenCalled();
    expect(cpSpy).not.toHaveBeenCalled();
    expect(storedSpy).toHaveBeenCalledWith("ai-generated/conv-1/abc123.pdf");
    expect(document.querySelector("iframe")?.getAttribute("src")).toContain("blob:checkpoint-preview#page=1");
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Open" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Request revision" })).toBeNull();
  });

  it("opens FilePreviewModal via GET /api/checkpoints/{id}/content (A1) when PDF has match === null without calling diff", async () => {
    const diffSpy = vi.spyOn(checkpointsApi, "diff");
    const pdfBytes = "%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Type /Page >> endobj\n%%EOF";
    const cpSpy = vi.spyOn(conversations, "downloadCheckpointFile").mockResolvedValue({
      blob: new Blob([pdfBytes], { type: "application/pdf" }),
    });
    const openFile = vi.fn().mockResolvedValue("");
    (window as unknown as { works: unknown }).works = { desktop: { openFile } };

    render(createElement(PreviewHost));
    await openCheckpointInPreview(makeFile({ id: 77 }), { entries: [], conversationId: "conv-42" });

    await waitFor(() => {
      expect(screen.getByText("Page 1 / 2")).toBeTruthy();
    });

    expect(diffSpy).not.toHaveBeenCalled();
    expect(cpSpy).toHaveBeenCalledWith(77, "conv-42");
    expect(document.querySelector("iframe")?.getAttribute("src")).toContain("blob:checkpoint-preview#page=1");
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Request revision" })).toBeNull();
    expect(screen.queryByText(/^Diff$/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(openFile).toHaveBeenCalledWith("C:\\Users\\user\\Downloads\\Kalkulator_Advance_Python.pdf", "conv-42");
  });

  it("routes all visual preview kinds (image, docx, xlsx, csv, pptx, audio, video) to FilePreviewModal without calling diff", async () => {
    const diffSpy = vi.spyOn(checkpointsApi, "diff");
    const samples = [
      "chart.png",
      "report.docx",
      "sheet.xlsx",
      "table.csv",
      "slides.pptx",
      "clip.mp3",
      "demo.mp4",
    ];

    for (const filename of samples) {
      closeFilePreview();
      const box: { value: ReturnType<typeof useFilePreview> } = { value: null };
      function Capture() {
        box.value = useFilePreview();
        return null;
      }
      const { unmount } = render(createElement(Capture));
      await openCheckpointInPreview(makeFile({ id: 100, path: `D:\\kerja\\${filename}` }), {
        entries: [],
        conversationId: "conv-1",
      });
      await waitFor(() => expect(box.value).not.toBeNull());
      const captured = box.value;
      expect(isArtifactPreview(captured)).toBe(false);
      expect(isDiffPreview(captured)).toBe(false);
      if (captured && !isArtifactPreview(captured) && !isDiffPreview(captured)) {
        expect(captured.checkpointId).toBe(100);
        expect(captured.conversationId).toBe("conv-1");
        expect(captured.name).toBe(filename);
      }
      unmount();
    }
    expect(diffSpy).not.toHaveBeenCalled();
  });

  it("does not call diff for binary non-visual files (e.g. .zip, .bin, .exe) and shows binary notice without document toolbar", async () => {
    const diffSpy = vi.spyOn(checkpointsApi, "diff");
    render(createElement(PreviewHost));

    await openCheckpointInPreview(makeFile({ id: 55, path: "D:\\kerja\\archive.zip" }), {
      entries: [],
      conversationId: "conv-1",
    });

    expect(await screen.findByText("No preview for binary files.")).toBeTruthy();
    expect(diffSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Request revision" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
  });

  it("renders text diff in dedicated DiffPreviewModal (B1) using ChatDiffView without ChatArtifactDocument toolbar", async () => {
    const diffSpy = vi.spyOn(checkpointsApi, "diff").mockResolvedValue({
      diff: "--- a/kalkulator.py\n+++ b/kalkulator.py\n@@ -1,2 +0,0 @@\n-def add(a, b):\n-    return a + b\n",
      binary: false,
      truncated: false,
    });
    const openFile = vi.fn().mockResolvedValue("");
    (window as unknown as { works: unknown }).works = { desktop: { openFile } };

    render(createElement(PreviewHost));
    await openCheckpointInPreview(
      makeFile({ id: 91, path: "D:\\kerja\\kalkulator.py", tool: "write_file" }),
      { entries: [], conversationId: "conv-9" },
    );

    const diffGroup = await screen.findByRole("group", { name: "Proposed changes" });
    expect(diffSpy).toHaveBeenCalledWith(91);
    expect(screen.getByText("kalkulator.py")).toBeTruthy();
    expect(screen.getByText("D:\\kerja\\kalkulator.py")).toBeTruthy();
    // CodeView unifiedDiff memakai +1,2 dari header hunk terbalik @@ -0,0 +1,2 @@ untuk nomor baris tambah
    expect(diffGroup.textContent).toContain("1+def add(a, b):");
    expect(diffGroup.textContent).toContain("2+    return a + b");

    // Dedicated diff modal has Copy + Open, and NO document toolbar (Download / Export / Request revision)
    expect(screen.queryByRole("button", { name: "Request revision" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining("@@ -0,0 +1,2 @@"));
    });

    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(openFile).toHaveBeenCalledWith("D:\\kerja\\kalkulator.py", "conv-9");
  });
});
