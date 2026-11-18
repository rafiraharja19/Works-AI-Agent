// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { ChatSteerStrip } from "@/components/chat-steer-strip";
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

const type = (editor: HTMLElement, text: string) => {
  editor.textContent = text;
  fireEvent.input(editor);
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
};

const setup = (props: Partial<React.ComponentProps<typeof ChatComposer>> = {}) => {
  stubBackend({});
  const onQueue = vi.fn();
  const onSend = vi.fn(async () => true);
  renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onQueue={onQueue} onStop={vi.fn()} canStop streaming steering {...props} />);
  return { onQueue, onSend };
};

describe("ChatComposer steer (14c-6)", () => {
  it("saat giliran berjalan placeholder 'Add a note…', Stop dan Kirim catatan tampil berdampingan", async () => {
    setup();
    const editor = await screen.findByRole("textbox");
    expect(editor.getAttribute("aria-label")).toBe("Add a note to the current task…");
    expect(screen.getByRole("button", { name: "Stop answer" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send note" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Kirim = steer: teks diteruskan ke onQueue, kolom dikosongkan, onSend tidak dipanggil", async () => {
    const { onQueue, onSend } = setup();
    const editor = await screen.findByRole("textbox");
    type(editor, "Use the 2026 tax rate");
    const send = screen.getByRole("button", { name: "Send note" }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    expect(onQueue).toHaveBeenCalledWith("Use the 2026 tax rate");
    expect(onSend).not.toHaveBeenCalled();
    expect(editor.textContent).toBe("");
  });

  it("tanpa steering (mis. menunggu izin) perilaku antrean AS-32 tetap: placeholder antre, tombol kirim tidak ada", async () => {
    setup({ steering: false });
    const editor = await screen.findByRole("textbox");
    expect(editor.getAttribute("aria-label")).toBe("Queue a message for after this turn");
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });
});

describe("ChatSteerStrip (14c-6)", () => {
  const note = { id: "s1", text: "Use 2026", state: "waiting" as const };

  it("satu catatan: '1 note waiting' dengan Edit dan Remove", async () => {
    const onEdit = vi.fn();
    const onRemove = vi.fn();
    renderWithApp(<ChatSteerStrip notes={[note]} onEdit={onEdit} onRemove={onRemove} />);
    expect(await screen.findByText("1 note waiting")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(onEdit).toHaveBeenCalledWith(note);
    expect(onRemove).toHaveBeenCalledWith(note);
  });

  it("catatan 'stopped' tidak muncul di strip", () => {
    const { container } = renderWithApp(<ChatSteerStrip notes={[{ ...note, state: "stopped" }]} onEdit={vi.fn()} onRemove={vi.fn()} />);
    expect(container.querySelector("[data-steer-strip]")).toBeNull();
  });
});
