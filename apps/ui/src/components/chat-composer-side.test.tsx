// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { buttonVariants } from "@/components/ui/button";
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

const setup = (props: Partial<React.ComponentProps<typeof ChatComposer>> = {}) => {
  stubBackend({});
  const onSend = vi.fn(async () => true);
  const view = renderWithApp(<ChatComposer variant="side" attachments={[]} prefill={null} onSend={onSend} placeholder="Ask about this answer" {...props} />);
  return { onSend, ...view };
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

describe("ChatComposer variant=side (R6, N14b-47/55)", () => {
  it("cangkang, padding wrapper, dan lebar sama dengan composer utama; tanpa pemilih model/mode", async () => {
    const { container } = setup();
    await screen.findByRole("textbox");
    const shell = container.querySelector("[data-side-composer]") as HTMLElement;
    expect(shell.className).toContain("composer-shell");
    expect(shell.className).toContain("max-w-(--chat-column-width)");
    expect((container.querySelector("[data-chat-composer]") as HTMLElement).className).toContain("px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2");
    expect(screen.queryByRole("button", { name: /model/i })).toBeNull();
  });

  it("Enter mengirim, Shift+Enter melanjutkan nomor, slash tidak membuka menu", async () => {
    const { onSend } = setup();
    const editor = await screen.findByRole("textbox");
    type(editor, "1. satu");
    fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
    expect(editor.textContent).toContain("2.");
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(onSend).toHaveBeenCalledOnce();
    type(editor, "/");
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("lampiran lewat callback pemanggil, bukan store chat", async () => {
    const onRemoveAttachment = vi.fn();
    const file = new File(["x"], "a.pdf", { type: "application/pdf" });
    const { container } = setup({ attachments: [{ file, url: null, name: "a.pdf" }], onRemoveAttachment });
    await screen.findByRole("textbox");
    expect(container.querySelector("[data-attachment-kind]")?.className).toContain("h-8");
    fireEvent.click(screen.getByRole("button", { name: "Remove attachment: a.pdf" }));
    expect(onRemoveAttachment).toHaveBeenCalledWith(0);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("draft awal dan perubahan dilaporkan ke pemanggil", async () => {
    const onDraftChange = vi.fn();
    setup({ initialDraft: "halo", onDraftChange });
    const editor = await screen.findByRole("textbox");
    expect(editor.textContent).toBe("halo");
    type(editor, "halo dunia");
    expect(onDraftChange).toHaveBeenLastCalledWith("halo dunia");
  });

  it("tombol kontrol berbagi dasar Button: radius kontrol, tanpa pop up (N14b-54, 4.1)", async () => {
    const { container } = setup();
    await screen.findByRole("textbox");
    const shared = ["rounded-control"];
    expect(buttonVariants({ variant: "plain", size: 32, square: true })).not.toMatch(/hover:(-translate-y-px|scale-\[1\.03\]|shadow-popover)/);
    const attach = container.querySelector("[data-composer-controls] button") as HTMLElement;
    for (const cls of shared) expect(attach.className).toContain(cls);
    const send = screen.getByRole("button", { name: "Send" });
    for (const cls of shared) expect(send.className).toContain(cls);
  });

  it("20 lampiran: tile membungkus, strip dibatasi tinggi + gulir internal, tiap tile bernama dan punya X", async () => {
    const names = Array.from({ length: 20 }, (_, i) => (i % 5 === 0 ? `nama-berkas-yang-sangat-panjang-sekali-nomor-${i}.pdf` : `berkas-${i}.${["png", "pdf", "txt", "md"][i % 4]}`));
    const attachments = names.map((name) => ({ file: new File(["x"], name, { type: "application/pdf" }), url: null, name }));
    const { container } = setup({ attachments });
    await screen.findByRole("textbox");
    const tiles = container.querySelectorAll("[data-attachment-kind]");
    expect(tiles.length).toBe(20);
    const strip = tiles[0].parentElement as HTMLElement;
    expect(strip.className).toMatch(/flex-wrap/);
    expect(strip.className).toMatch(/max-h-\[120px\]/);
    expect(strip.className).toMatch(/overflow-y-auto/);
    expect(strip.className).not.toMatch(/overflow-x-auto|flex-nowrap/);
    for (const name of names) expect(screen.getByRole("button", { name: `Remove attachment: ${name}` })).toBeTruthy();
  });
});
