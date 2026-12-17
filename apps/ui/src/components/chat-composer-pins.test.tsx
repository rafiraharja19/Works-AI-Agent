// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { webOriginFor, inheritWebOrigin, queueWebAttachment, takeWebAttachments } from "@/lib/browser/web-attachment";
import { getAnnotation, setAnnotation } from "@/lib/image-pins";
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
  const ctx = new Proxy({}, { get: () => () => undefined });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
    cb(new Blob(["png"], { type: "image/png" }));
  };
  URL.createObjectURL ??= () => "blob:test";
  URL.revokeObjectURL ??= () => undefined;
  globalThis.Image = class {
    naturalWidth = 100;
    naturalHeight = 50;
    onload: (() => void) | null = null;
    set src(_: string) {
      queueMicrotask(() => this.onload?.());
    }
  } as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const png = (name: string) => new File(["x"], name, { type: "image/png" });
const setup = (file: File, props: Partial<React.ComponentProps<typeof ChatComposer>> = {}) => {
  stubBackend({});
  const onSend = vi.fn(async () => true);
  const onReplaceAttachment = vi.fn();
  renderWithApp(<ChatComposer variant="side" attachments={[{ file, url: null, name: file.name }]} prefill={null} onSend={onSend} onReplaceAttachment={onReplaceAttachment} placeholder="Reply" {...props} />);
  return { onSend, onReplaceAttachment };
};
const type = (editor: HTMLElement, text: string) => {
  editor.textContent = text;
  fireEvent.input(editor);
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
};

describe("lampiran gambar beranotasi di composer (34.9e)", () => {
  it("tile gambar punya tombol anotasi; Done mengganti lampiran dengan PNG berpin yang membawa catatan", async () => {
    const file = png("foto.png");
    const { onReplaceAttachment } = setup(file);
    await screen.findByRole("textbox");
    fireEvent.click(document.querySelector("[data-attachment-annotate]") as Element);
    await screen.findByText("Annotate image");
    const canvas = screen.getByLabelText("Screenshot canvas");
    fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.change(document.querySelector("[data-draw-pin-note]") as Element, { target: { value: "ganti judul" } });
    fireEvent.click(await screen.findByText("Done"));
    await vi.waitFor(() => expect(onReplaceAttachment).toHaveBeenCalled());
    const [index, next] = onReplaceAttachment.mock.calls[0] as [number, File];
    expect(index).toBe(0);
    expect(next.name).toBe("foto-pins.png");
    expect(getAnnotation(next)?.pins).toEqual([{ n: 1, text: "ganti judul" }]);
    expect(getAnnotation(next)?.source).toBe(file);
  });

  it("Send mengirim teks + daftar catatan bernomor; tanpa Send tidak ada yang terkirim", async () => {
    const annotated = png("foto-pins.png");
    setAnnotation(annotated, { source: png("foto.png"), ops: [], pins: [{ n: 1, text: "salah" }, { n: 2, text: "" }, { n: 3, text: "pindah" }] });
    const { onSend } = setup(annotated);
    const editor = await screen.findByRole("textbox");
    expect(screen.getByText("3 pins")).toBeTruthy();
    expect(onSend).not.toHaveBeenCalled();
    type(editor, "tolong perbaiki");
    fireEvent.keyDown(editor, { key: "Enter" });
    await vi.waitFor(() => expect(onSend).toHaveBeenCalledOnce());
    const sent = (onSend.mock.calls[0] as unknown as [string])[0];
    expect(sent).toBe("tolong perbaiki\n\nImage notes (foto-pins.png; numbers match the pins drawn on the image):\n1. salah\n3. pindah");
  });

  it("gambar asal web tetap bertanda web:attachment setelah dianotasi; catatan sendiri tidak dibungkus untrusted_web_content", async () => {
    const original = png("web-drawing.png");
    queueWebAttachment("sc1", { kind: "draw", url: "https://example.com/p", files: [original] });
    takeWebAttachments("sc1");
    expect(webOriginFor([original])).toBe(JSON.stringify(["https://example.com/p"]));
    const annotated = png("web-drawing-pins.png");
    inheritWebOrigin(original, annotated);
    setAnnotation(annotated, { source: original, ops: [], pins: [{ n: 1, text: "cek tautan" }] });
    expect(webOriginFor([annotated])).toBe(JSON.stringify(["https://example.com/p"]));
    const { onSend } = setup(annotated);
    const editor = await screen.findByRole("textbox");
    fireEvent.keyDown(editor, { key: "Enter" });
    await vi.waitFor(() => expect(onSend).toHaveBeenCalledOnce());
    expect((onSend.mock.calls[0] as unknown as [string])[0]).not.toContain("untrusted_web_content");
  });
});
