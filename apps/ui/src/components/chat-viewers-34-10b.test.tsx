// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatFilePreviewPanel } from "@/components/chat-file-preview-panel";
import { ChatNotebookPreview } from "@/components/chat-notebook-preview";
import { ChatTablePreview } from "@/components/chat-table-preview";

const addFile = vi.fn();
vi.mock("@/lib/add-to-chat", async (orig) => ({ ...(await orig<typeof import("@/lib/add-to-chat")>()), addFileToChat: (...a: unknown[]) => addFile(...a) }));

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const evilNotebook = JSON.stringify({
  nbformat: 4,
  cells: [{ cell_type: "code", source: "x", outputs: [
    { output_type: "display_data", data: { "text/html": "<img src=x onerror=window.__pwned=1><script>window.__pwned=1</script>", "text/plain": "plain" } },
    { output_type: "display_data", data: { "application/javascript": "window.__pwned=1" } },
    { output_type: "display_data", data: { "image/svg+xml": "<svg onload=window.__pwned=1></svg>" } },
  ] }],
});

describe("viewers 34.10b", () => {
  it("never renders HTML/JS/SVG notebook output", () => {
    const { container } = render(<ChatNotebookPreview text={evilNotebook} name="e.ipynb" />);
    expect(container.querySelector("script, svg[onload], img[onerror], iframe")).toBeNull();
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
    expect(screen.getAllByText(/not shown/i).length).toBeGreaterThan(0);
    expect(container.textContent).toContain("plain");
  });

  it("renders markdown cells through the sanitizer and png outputs as data images", () => {
    const text = JSON.stringify({ nbformat: 4, cells: [
      { cell_type: "markdown", source: "# Title <script>window.__pwned=1</script>" },
      { cell_type: "code", source: "1", outputs: [{ output_type: "display_data", data: { "image/png": "iVBORw0KGgo=" } }] },
    ] });
    const { container } = render(<ChatNotebookPreview text={text} name="a.ipynb" />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgo=");
  });

  it("shows CSV as plain-text cells with a truncation note", () => {
    const rows = Array.from({ length: 300 }, (_, i) => `${i},"=1+1",<b>x</b>`).join("\n");
    const { container } = render(<ChatTablePreview text={`a,b,c\n${rows}`} name="t.csv" />);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(200);
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toContain("=1+1");
    expect(container.textContent).toMatch(/200 of 300/);
  });

  it("panel: csv uses the table viewer and Add to chat attaches the file", async () => {
    render(<ChatFilePreviewPanel file={{ fileId: "f", name: "q.csv", mimeType: "text/csv" }} onClose={() => {}} loader={async () => ({ blob: new Blob(["a,b\n1,2"], { type: "text/csv" }) })} />);
    await waitFor(() => expect(document.querySelector("[data-table-preview]")).not.toBeNull());
    screen.getByRole("button", { name: /Add to chat/ }).click();
    expect(addFile).toHaveBeenCalledWith(expect.any(Blob), "q.csv", undefined);
  });

  it("panel: media stays on the local blob url", async () => {
    render(<ChatFilePreviewPanel file={{ fileId: "f", name: "a.mp4", mimeType: "video/mp4" }} onClose={() => {}} loader={async () => ({ blob: new Blob(["v"], { type: "video/mp4" }) })} />);
    await waitFor(() => expect(document.querySelector("video")).not.toBeNull());
    expect(document.querySelector("video")?.getAttribute("src")).toBe("blob:test");
    expect(screen.getByRole("button", { name: /Add to chat/ })).toBeTruthy();
  });

  it("panel: Add to chat is disabled over 1 MB", async () => {
    render(<ChatFilePreviewPanel file={{ fileId: "f", name: "a.mp3", mimeType: "audio/mpeg" }} onClose={() => {}} loader={async () => ({ blob: new Blob([new Uint8Array(1024 * 1024 + 1)], { type: "audio/mpeg" }) })} />);
    await waitFor(() => expect(document.querySelector("audio")).not.toBeNull());
    expect((screen.getByRole("button", { name: /Add to chat/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
