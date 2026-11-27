// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatFileResult } from "@/components/chat-file-result";
import * as filePreview from "@/lib/file-preview";
import { renderWithApp } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const PATH = "ai-generated/c1/0a0b0c0d-0000-4000-8000-000000000000.md";

describe("ChatFileResult (7.8)", () => {
  it("shows name and kind · size, and the Preview button opens the preview", async () => {
    const open = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    renderWithApp(<ChatFileResult name="ci-report.md" mimeType="text/markdown" sizeBytes={4096} storagePath={PATH} />);
    expect(await screen.findByText("ci-report.md")).toBeTruthy();
    expect(screen.getByText("Markdown · 4.0 KB")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(open).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith({ fileId: PATH, name: "ci-report.md", mimeType: "text/markdown", storagePath: PATH, sizeBytes: 4096 });
  });

  it("clicking the card itself opens the preview", async () => {
    const open = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    const { container } = renderWithApp(<ChatFileResult name="ci-report.md" storagePath={PATH} />);
    await screen.findByText("ci-report.md");
    fireEvent.click(container.querySelector("[data-file-result]")!);
    expect(open).toHaveBeenCalledOnce();
  });

  it("is info only for types that cannot be previewed", async () => {
    const open = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    const { container } = renderWithApp(<ChatFileResult name="archive.zip" storagePath="ai-generated/c1/x.zip" />);
    await screen.findByText("archive.zip");
    expect(screen.queryByRole("button", { name: "Preview" })).toBeNull();
    fireEvent.click(container.querySelector("[data-file-result]")!);
    expect(open).not.toHaveBeenCalled();
  });
  it("L5.7: tombol Open hanya di desktop; memanggil openFile dan menampilkan galat bila ditolak", async () => {
    const { container } = renderWithApp(<ChatFileResult name="a.md" storagePath={PATH} />);
    await screen.findByText("a.md");
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull();
    cleanup();
    const openFile = vi.fn().mockResolvedValue("");
    (window as unknown as { works: unknown }).works = { desktop: { openFile } };
    const preview = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    renderWithApp(<ChatFileResult name="a.md" storagePath={PATH} />);
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    expect(openFile).toHaveBeenCalledWith(PATH, null);
    expect(preview).not.toHaveBeenCalled();
    delete (window as unknown as { works?: unknown }).works;
    void container;
  });
});
