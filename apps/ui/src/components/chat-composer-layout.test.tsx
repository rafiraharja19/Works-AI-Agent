// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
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

beforeEach(() => {
  vi.stubGlobal("MediaRecorder", class { static isTypeSupported = () => true; });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn() } });
  stubBackend({
    "GET /api/conversations/c1/mode": { mode: "manual", last_mode: "manual", modes: ["manual", "plan", "auto"] },
    "GET /api/conversations/c1/model": { model: null, available: [] },
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: undefined });
});

const setup = (props: Partial<React.ComponentProps<typeof ChatComposer>> = {}) => {
  const onSend = vi.fn(async () => true);
  const view = renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} modelConversationId="c1" modeConversationId="c1" {...props} />);
  return { onSend, ...view };
};
const type = (editor: HTMLElement, text: string) => {
  editor.textContent = text;
  fireEvent.input(editor);
  // Kursor di ujung teks seperti saat mengetik sungguhan.
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
};

describe("susunan composer ala Claude.ai (14b.10a-R)", () => {
  it("area tulis di lapis atas dan baris kontrol di bawahnya", async () => {
    const { container } = setup();
    const editor = await screen.findByRole("textbox");
    const controls = container.querySelector("[data-composer-controls]")!;
    expect(controls).not.toBeNull();
    expect(editor.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(controls.contains(editor)).toBe(false);
  });

  it("baris kontrol berurutan (mockup 7.6): lampiran, mode, teks lipat, model, suara, kirim", async () => {
    const { container } = setup();
    await screen.findByRole("button", { name: "Work mode: Manual" });
    const controls = container.querySelector("[data-composer-controls]")!;
    const order = [
      controls.querySelector('[aria-label="Add files"], [aria-label="Attach"], [data-attach-trigger]') ?? screen.getAllByRole("button").find((b) => /attach/i.test(b.getAttribute("aria-label") ?? "")),
      screen.getByRole("button", { name: /^Work mode:/ }),
      controls.querySelector("[data-composer-strip-placeholder]"),
      screen.getByRole("button", { name: /^Model:/ }),
      screen.getByRole("button", { name: "Voice input" }),
      screen.getByRole("button", { name: "Send" }),
    ] as HTMLElement[];
    expect(order.every(Boolean)).toBe(true);
    for (let i = 0; i < order.length - 1; i++) expect(order[i]!.compareDocumentPosition(order[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("mikrofon dan kirim tampil bersamaan; kirim nonaktif saat kosong dan aktif saat ada teks", async () => {
    setup();
    const editor = await screen.findByRole("textbox");
    expect(screen.getByRole("button", { name: "Voice input" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    type(editor, "halo");
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Voice input" })).toBeTruthy();
  });

  it("tidak ada kalimat peringatan 'can make mistakes' (10e-1)", async () => {
    const { container } = setup();
    await screen.findByRole("textbox");
    expect(container.querySelector("[data-composer-disclaimer]")).toBeNull();
    expect(container.textContent).not.toMatch(/can make mistakes/i);
  });

  it("tidak ada ikon Enter dekoratif, baik kosong maupun berisi teks", async () => {
    const { container } = setup();
    const editor = await screen.findByRole("textbox");
    expect(container.querySelector("[data-composer-enter-hint]")).toBeNull();
    type(editor, "halo");
    expect(container.querySelector("[data-composer-enter-hint]")).toBeNull();
  });

  it("Enter selalu mengirim, termasuk di baris daftar bernomor; Shift+Enter melanjutkan nomor", async () => {
    const { onSend } = setup();
    const editor = await screen.findByRole("textbox");
    type(editor, "1. satu");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("1. satu"));
    type(editor, "1. satu");
    fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });
    await waitFor(() => expect(editor.textContent).toBe("1. satu\n2. "));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("Enter dalam komposisi IME tidak mengirim dan Enter kosong tidak mengirim", async () => {
    const { onSend } = setup();
    const editor = await screen.findByRole("textbox");
    type(editor, "halo");
    fireEvent.keyDown(editor, { key: "Enter", keyCode: 229 });
    expect(onSend).not.toHaveBeenCalled();
    type(editor, "");
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("fokus kembali ke area tulis setelah pesan terkirim", async () => {
    const { onSend } = setup();
    const editor = await screen.findByRole("textbox");
    type(editor, "halo");
    (screen.getByRole("button", { name: "Send" }) as HTMLElement).focus();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(onSend).toHaveBeenCalled());
    await waitFor(() => expect(document.activeElement).toBe(editor));
  });
});
