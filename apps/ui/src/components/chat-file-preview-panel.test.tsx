// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatFilePreviewPanel } from "@/components/chat-file-preview-panel";
import type { GoogleSettingsStatus } from "@/components/settings/google-section";
import { resetGoogleStatusForTests, setGoogleStatus } from "@/lib/files/google/status";
import { driveSink } from "@/lib/files/sinks/drive";
import * as officePreview from "@/lib/office-preview";
import { createDefaultWorkspaceLayout, getActiveTab, getWorkspaceLayout, resetWorkspaceStore } from "@/lib/workspace";
import { localSink } from "@/lib/files/sinks/local";

const writeTextMock = vi.fn().mockResolvedValue(undefined);

// Penampil asli tidak jalan di jsdom: dibuat gagal supaya tampilan sederhana (cadangan) yang diuji.
vi.mock("@silurus/ooxml/docx", () => ({ DocxScrollViewer: class { constructor() { throw new Error("no canvas"); } } }));

beforeEach(() => {
  if (!URL.createObjectURL) {
    URL.createObjectURL = vi.fn(() => "blob:test-preview");
  } else {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test-preview");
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
  cleanup();
  vi.restoreAllMocks();
  delete (window as unknown as { works?: unknown }).works;
});

describe("ChatFilePreviewPanel centered modal (25c.4, T5 + T4 frame)", () => {
  it("opens directly in centered modal below --window-controls-h with T4 frame and closes on Close button", async () => {
    const onClose = vi.fn();
    render(
      <ChatFilePreviewPanel
        file={{ fileId: "f1", name: "notes.txt", mimeType: "text/plain" }}
        onClose={onClose}
        loader={async () => ({ blob: new Blob(["line 1\nline 2"], { type: "text/plain" }) })}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByRole("status")).toBeNull();
    });

    const dialog = document.querySelector<HTMLElement>("[data-file-preview-dialog]");
    expect(dialog).not.toBeNull();
    expect(dialog!.getAttribute("role")).toBe("dialog");
    expect(dialog!.getAttribute("aria-modal")).toBe("true");
    expect(dialog!.className).toContain("max-h-[calc(100vh-var(--window-controls-h)-16px)]");
    expect(dialog!.parentElement?.className).toContain("pt-[calc(var(--window-controls-h)+8px)]");

    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders PDF actions: page navigation, Download, and Open", async () => {
    const pdfBytes = "%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n2 0 obj << /Type /Page >> endobj\n%%EOF";
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    render(
      <ChatFilePreviewPanel
        file={{ fileId: "pdf-1", name: "Laporan_Q4.pdf", mimeType: "application/pdf", sizeBytes: 1400 }}
        onClose={() => undefined}
        loader={async () => ({ blob: new Blob([pdfBytes], { type: "application/pdf" }) })}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Page 1 / 2")).toBeTruthy();
    });

    const prevBtn = screen.getByRole("button", { name: "Previous page" });
    const nextBtn = screen.getByRole("button", { name: "Next page" });
    expect((prevBtn as HTMLButtonElement).disabled).toBe(true);
    expect((nextBtn as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(nextBtn);
    expect(screen.getByText("Page 2 / 2")).toBeTruthy();
    const iframe = document.querySelector<HTMLIFrameElement>("iframe");
    expect(iframe?.getAttribute("src")).toContain("#page=2");

    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(openSpy).toHaveBeenCalled();
  });

  it("renders Office (DOCX) actions: Copy text, Download, Open in Word", async () => {
    vi.spyOn(officePreview, "parseOfficePreview").mockResolvedValue({
      kind: "docx",
      html: "<h1>Proposal Proyek</h1><p>Latar belakang.</p>",
    });
    const openFile = vi.fn().mockResolvedValue("");
    (window as unknown as { works: unknown }).works = { desktop: { openFile } };

    render(
      <ChatFilePreviewPanel
        file={{
          fileId: "doc-1",
          name: "Proposal.docx",
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          storagePath: "ai-generated/Proposal.docx",
        }}
        onClose={() => undefined}
        loader={async () => ({ blob: new Blob(["docx"], { type: "application/octet-stream" }) })}
      />,
    );

    // Note: when storagePath is set, FilePreviewModal calls downloadStoredFile, so test with fileId only for Copy text + Download,
    // and verify Open in Word button label exists.
    cleanup();
    render(
      <ChatFilePreviewPanel
        file={{
          fileId: "doc-1",
          name: "Proposal.docx",
          mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }}
        onClose={() => undefined}
        loader={async () => ({ blob: new Blob(["docx"], { type: "application/octet-stream" }) })}
      />,
    );

    const copyBtn = await screen.findByRole("button", { name: "Copy text" });
    await waitFor(() => {
      expect((copyBtn as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("Proposal ProyekLatar belakang.");
    });

    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Open in Word" })[0]).toBeTruthy();
  });

  it("says there is no text when the document can't be read for Copy text", async () => {
    vi.spyOn(officePreview, "parseOfficePreview").mockRejectedValue(new Error("broken"));
    render(
      <ChatFilePreviewPanel
        file={{ fileId: "doc-2", name: "Broken.docx" }}
        onClose={() => undefined}
        loader={async () => ({ blob: new Blob(["docx"]) })}
      />,
    );

    const copyBtn = await screen.findByRole("button", { name: "Copy text" });
    await waitFor(() => expect((copyBtn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(copyBtn);
    expect(await screen.findByRole("button", { name: "No text to copy" })).toBeTruthy();
    expect(writeTextMock).not.toHaveBeenCalled();
  });

  it("renders Markdown with Preview/Source toggle, Copy, and Download", async () => {
    render(
      <ChatFilePreviewPanel
        file={{ fileId: "md-1", name: "README.md", mimeType: "text/markdown" }}
        onClose={() => undefined}
        loader={async () => ({ blob: new Blob(["# Kalkulator\n\nJalankan python."], { type: "text/markdown" }) })}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByRole("status")).toBeNull();
    });

    expect(screen.getByRole("radio", { name: "Preview" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Source" }).getAttribute("aria-checked")).toBe("false");

    fireEvent.click(screen.getByRole("radio", { name: "Source" }));
    expect(screen.getByRole("radio", { name: "Source" }).getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("# Kalkulator\n\nJalankan python.");
    });
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
  });

  it("renders Image with zoom controls in (-, %, +) order, high-contrast token buttons, Copy, and Download", async () => {
    render(
      <ChatFilePreviewPanel
        file={{ fileId: "img-1", name: "grafik.png", mimeType: "image/png" }}
        onClose={() => undefined}
        loader={async () => ({ blob: new Blob(["png"], { type: "image/png" }) })}
      />,
    );

    await waitFor(() => {
      expect(screen.getByAltText("grafik.png")).toBeTruthy();
    });

    const zoomOutBtn = screen.getByRole("button", { name: "Zoom out" });
    const zoomLabel = screen.getByText("100%");
    const zoomInBtn = screen.getByRole("button", { name: "Zoom in" });

    // Urutan DOM: tombol -, label persen, tombol + (Fase 27.1 / A1)
    expect(zoomOutBtn.compareDocumentPosition(zoomLabel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(zoomLabel.compareDocumentPosition(zoomInBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Kontras tombol zoom memakai varian secondary + token desain (tanpa warna lokal)
    for (const btn of [zoomOutBtn, zoomInBtn]) {
      expect(btn.getAttribute("data-variant")).toBe("secondary");
      expect(btn.className).toContain("text-foreground");
      expect(btn.className).toContain("bg-surface");
      expect(btn.className).toContain("border-emphasis");
    }

    fireEvent.click(zoomInBtn);
    expect(screen.getByText("125%")).toBeTruthy();
    fireEvent.click(zoomOutBtn);
    expect(screen.getByText("100%")).toBeTruthy();

    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
  });

  it("renders Artifact (options-card / Approach Options) in full with Copy and Export, never 'This visual can't be shown.'", async () => {
    const saveSpy = vi.spyOn(localSink, "save").mockResolvedValue({ ok: true });
    render(
      <ChatFilePreviewPanel
        file={{
          kind: "artifact",
          artifact: {
            type: "options-card",
            title: "Approach Options",
            options: [
              { title: "Refactor bertahap", description: "Risiko rendah · 3 hari", bullets: ["Ubah per modul"] },
              { title: "Tulis ulang modul", description: "Risiko tinggi · 8 hari", bullets: ["Desain baru"] },
            ],
          },
        }}
        onClose={() => undefined}
      />,
    );

    expect(screen.getByText("Approach Options")).toBeTruthy();
    expect(screen.getByText("Artifact · Options")).toBeTruthy();
    expect(screen.getByText("Refactor bertahap")).toBeTruthy();
    expect(screen.getByText("Tulis ulang modul")).toBeTruthy();
    expect(document.body.textContent).not.toContain("This visual can't be shown.");

    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalled();
    });
    expect(writeTextMock.mock.calls[0]?.[0]).toContain("Refactor bertahap");

    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalled());
    expect(saveSpy.mock.calls[0]?.[1]).toBe("Approach-Options.md");
    expect(await (saveSpy.mock.calls[0]![0] as Blob).text()).toContain("Refactor bertahap");
  });
});

const driveStatus = () =>
  setGoogleStatus({ drive: { configured: true, connected: true, save_folder: { id: "f", name: "Reports" } } } as unknown as GoogleSettingsStatus);

describe("preview panel Save to Google Drive (25d.6)", () => {
  it("Export opens the save menu and uploads to Drive", async () => {
    driveStatus();
    vi.spyOn(driveSink, "available").mockReturnValue(true);
    vi.spyOn(driveSink, "preload").mockImplementation(() => undefined);
    const save = vi.spyOn(driveSink, "save").mockResolvedValue({ ok: true, url: "https://example.test/f", folderName: "Reports" });
    render(
      <ChatFilePreviewPanel
        file={{
          kind: "artifact",
          artifact: { type: "options-card", title: "Approach Options", options: [{ title: "Refactor bertahap", description: "x", bullets: ["y"] }] },
        }}
        onClose={() => undefined}
      />,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "Export" }), { key: "Enter" });
    fireEvent.click(await screen.findByText("Save to Google Drive"));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]?.[1]).toBe("Approach-Options.md");
    resetGoogleStatusForTests();
  });
});

describe("Open in tab (34.18c)", () => {
  beforeEach(() => {
    resetWorkspaceStore(createDefaultWorkspaceLayout());
    (window as unknown as { works?: unknown }).works = { desktop: { files: {} } };
  });
  const loader = async () => ({ blob: new Blob(["x"], { type: "text/plain" }) });

  it.each([
    ["berkas", { fileId: "", name: "a.ts", filePath: "C:\\kerja\\a.ts", conversationId: "c1" }],
    ["diff", { kind: "diff" as const, title: "a.ts", filePath: "C:\\kerja\\a.ts", diff: "+x", conversationId: "c1" }],
  ])("%s dengan jalur disk: membuka tab tetap dan menutup modal", (_label, file) => {
    const onClose = vi.fn();
    render(<ChatFilePreviewPanel file={file} onClose={onClose} loader={loader} />);
    fireEvent.click(screen.getByRole("button", { name: "Open in tab" }));
    const tab = getActiveTab(getWorkspaceLayout());
    expect([tab?.filePath, Boolean(tab?.isPreview), tab?.conversationId]).toEqual(["C:\\kerja\\a.ts", false, "c1"]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("lampiran tanpa jalur disk tidak punya tombolnya", () => {
    render(<ChatFilePreviewPanel file={{ fileId: "f1", name: "a.ts" }} onClose={() => undefined} loader={loader} />);
    expect(screen.queryByRole("button", { name: "Open in tab" })).toBeNull();
  });
});
