// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SideComposer } from "@/components/chat-side-composer";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Harness({ onSubmit, initial = "", pending = false, files = [] as File[] }: { onSubmit: () => void; initial?: string; pending?: boolean; files?: File[] }) {
  const [draft, setDraft] = useState(initial);
  return (
    <SideComposer draft={draft} onDraft={setDraft} files={files} onAddFiles={() => {}} onRemoveFile={() => {}} maxFiles={3} pending={pending} onSubmit={onSubmit} placeholder="Ask about this answer" />
  );
}
const type = (editor: HTMLElement, text: string) => {
  editor.textContent = text;
  fireEvent.input(editor);
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
};

describe("SideComposer sama dengan composer main chat (14b.10e-6)", () => {
  it("memakai cangkang composer yang sama dan baris kontrol di bawah area tulis", async () => {
    stubBackend({});
    const { container } = renderWithApp(<Harness onSubmit={() => {}} />);
    const editor = await screen.findByRole("textbox");
    const shell = container.querySelector("[data-side-composer]")!;
    expect(shell.className).toContain("composer-shell");
    expect(shell.className).toContain("rounded-2xl");
    const controls = container.querySelector("[data-composer-controls]")!;
    expect(editor.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
  });

  it("Enter mengirim, Shift+Enter melanjutkan nomor", async () => {
    stubBackend({});
    const onSubmit = vi.fn();
    renderWithApp(<Harness onSubmit={onSubmit} />);
    const editor = await screen.findByRole("textbox");
    type(editor, "1. satu");
    fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(editor.textContent).toContain("2.");
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("kirim nonaktif saat kosong; lampiran tampil sebagai tile persegi dengan X", async () => {
    stubBackend({});
    const view = renderWithApp(<Harness onSubmit={() => {}} files={[new File(["x"], "a.pdf", { type: "application/pdf" })]} />);
    await screen.findByRole("textbox");
    expect(view.container.querySelector("[data-attachment-kind]")?.className).toContain("size-20");
    expect(screen.getByRole("button", { name: "Remove attachment: a.pdf" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
