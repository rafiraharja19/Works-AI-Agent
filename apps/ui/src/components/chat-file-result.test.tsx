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

describe("ChatFileResult (AS-11)", () => {
  it("shows name, type · size and opens the preview sheet", async () => {
    const open = vi.spyOn(filePreview, "openFilePreview").mockImplementation(() => {});
    renderWithApp(<ChatFileResult fileId="f1" name="report.pdf" mimeType="application/pdf" sizeBytes={2048} />);
    expect(await screen.findByText("report.pdf")).toBeTruthy();
    expect(screen.getByText("PDF · 2.0 KB")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(open).toHaveBeenCalledWith({ fileId: "f1", name: "report.pdf", mimeType: "application/pdf" });
  });

  it("offers Show in folder only when a handler is given (Electron)", async () => {
    const onShow = vi.fn();
    const { rerender } = renderWithApp(<ChatFileResult fileId="f1" name="a.xlsx" />);
    await screen.findByText("a.xlsx");
    expect(screen.queryByRole("button", { name: /Show in folder/ })).toBeNull();
    rerender(<ChatFileResult fileId="f1" name="a.xlsx" onShowInFolder={onShow} />);
    fireEvent.click(screen.getByRole("button", { name: /Show in folder/ }));
    expect(onShow).toHaveBeenCalledOnce();
  });

  it("hides Preview for types that cannot be previewed", async () => {
    renderWithApp(<ChatFileResult fileId="f2" name="archive.zip" />);
    await screen.findByText("archive.zip");
    expect(screen.queryByRole("button", { name: "Preview" })).toBeNull();
  });
});
