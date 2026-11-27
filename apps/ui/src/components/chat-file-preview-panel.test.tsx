// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatFilePreviewPanel } from "@/components/chat-file-preview-panel";

beforeEach(() => {
  if (!URL.createObjectURL) {
    URL.createObjectURL = vi.fn(() => "blob:test-preview");
  }
  if (!URL.revokeObjectURL) {
    URL.revokeObjectURL = vi.fn();
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ChatFilePreviewPanel expanded modal (25c.3, T4 frame)", () => {
  it("positions expanded preview below --window-controls-h with matching T4 max-h", async () => {
    const onClose = vi.fn();
    render(
      <ChatFilePreviewPanel
        file={{ fileId: "f1", name: "notes.txt", mimeType: "text/plain" }}
        modal={false}
        onClose={onClose}
        loader={async () => ({ blob: new Blob(["line 1\nline 2"], { type: "text/plain" }) })}
      />,
    );

    await waitFor(() => {
      expect(screen.queryByRole("status")).toBeNull();
    });

    const expandButton = screen.getByRole("button", { name: "Expand preview" });
    fireEvent.click(expandButton);

    const dialog = document.querySelector<HTMLElement>("[data-file-preview-dialog]");
    expect(dialog).not.toBeNull();
    expect(dialog!.className).toContain("max-h-[calc(100vh-var(--window-controls-h)-16px)]");
    expect(dialog!.parentElement?.className).toContain("pt-[calc(var(--window-controls-h)+8px)]");
    expect(dialog!.parentElement?.className).not.toContain("sm:p-8");

    fireEvent.click(screen.getByRole("button", { name: "Collapse preview" }));
    expect(document.querySelector("[data-file-preview-dialog]")).toBeNull();
  });
});
