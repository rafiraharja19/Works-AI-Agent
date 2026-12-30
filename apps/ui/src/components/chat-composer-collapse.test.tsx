// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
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
  const view = renderWithApp(
    <ChatComposer
      attachments={[]}
      prefill={null}
      onSend={onSend}
      modelConversationId="c1"
      modeConversationId="c1"
      {...props}
    />,
  );
  return { onSend, ...view };
};

const shellOf = (container: HTMLElement) => container.querySelector<HTMLElement>(".composer-shell")!;

const typeText = (editor: HTMLElement, text: string) => {
  editor.textContent = text;
  fireEvent.input(editor);
};

describe("ChatComposer lipat dan buka (Fase 25d.2, D1)", () => {
  it("idle lipat saat mount meski fokus programatik di editor; radius 28 px (rounded-composer)", async () => {
    const { container } = setup();
    const editor = await screen.findByRole("textbox");
    const shell = shellOf(container);
    expect(shell.dataset.composerState).toBe("collapsed");
    expect(shell.className).toContain("rounded-composer");
    expect(document.activeElement).toBe(editor);
    expect(container.querySelector("[data-composer-strip-placeholder]")?.textContent).toBe("Reply to Works…");
  });

  it("membuka saat klik strip placeholder atau fokus keyboard dari luar", async () => {
    const { container } = setup();
    const editor = await screen.findByRole("textbox");
    const shell = shellOf(container);
    expect(shell.dataset.composerState).toBe("collapsed");

    fireEvent.click(container.querySelector("[data-composer-strip-placeholder]")!);
    expect(shell.dataset.composerState).toBe("open");
    expect(document.activeElement).toBe(editor);

    fireEvent.blur(shell, { relatedTarget: document.body });
    expect(shell.dataset.composerState).toBe("collapsed");

    fireEvent.focus(editor);
    expect(shell.dataset.composerState).toBe("open");
  });

  it("ketikan pertama saat lipat membuka composer tanpa kehilangan karakter", async () => {
    const { container } = setup();
    const editor = await screen.findByRole("textbox");
    const shell = shellOf(container);
    expect(shell.dataset.composerState).toBe("collapsed");

    typeText(editor, "H");
    expect(shell.dataset.composerState).toBe("open");
    expect(editor.textContent).toBe("H");
  });

  it("setelah kirim, composer lipat kembali dengan fokus keyboard tetap di editor", async () => {
    const { container, onSend } = setup();
    const editor = await screen.findByRole("textbox");
    const shell = shellOf(container);

    fireEvent.click(container.querySelector("[data-composer-strip-placeholder]")!);
    typeText(editor, "Halo Works");
    expect(shell.dataset.composerState).toBe("open");

    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("Halo Works"));
    await waitFor(() => expect(shell.dataset.composerState).toBe("collapsed"));
    expect(document.activeElement).toBe(editor);

    // Ketikan berikutnya setelah kirim langsung membuka kembali tanpa hilang.
    typeText(editor, "Lanjut");
    expect(shell.dataset.composerState).toBe("open");
    expect(editor.textContent).toBe("Lanjut");
  });

  it("draf tetap besar walau fokus keluar", async () => {
    const { container } = setup({ initialDraft: "Draf tersimpan" });
    const editor = await screen.findByRole("textbox");
    const shell = shellOf(container);
    expect(shell.dataset.composerState).toBe("open");
    expect(editor.textContent).toBe("Draf tersimpan");

    fireEvent.blur(shell, { relatedTarget: document.body });
    expect(shell.dataset.composerState).toBe("open");
  });

  it("lampiran tetap besar walau kosong dan tidak fokus", async () => {
    const file = new File(["pdf"], "soal.pdf", { type: "application/pdf" });
    const { container } = setup({ attachments: [{ file, url: null, name: "soal.pdf" }] });
    await screen.findByRole("textbox");
    const shell = shellOf(container);
    expect(shell.dataset.composerState).toBe("open");

    fireEvent.blur(shell, { relatedTarget: document.body });
    expect(shell.dataset.composerState).toBe("open");
  });

  it("paste dan drop berkas membuka composer", async () => {
    const onAttachFiles = vi.fn();
    const { container } = setup({ onAttachFiles });
    const editor = await screen.findByRole("textbox");
    const shell = shellOf(container);
    expect(shell.dataset.composerState).toBe("collapsed");

    fireEvent.paste(editor, {
      clipboardData: {
        items: [],
        getData: () => "teks tempel",
      },
    });
    expect(shell.dataset.composerState).toBe("open");

    // Reset ke lipat lalu uji drop berkas
    typeText(editor, "");
    fireEvent.blur(shell, { relatedTarget: document.body });
    expect(shell.dataset.composerState).toBe("collapsed");

    const dropped = new File(["isi"], "catatan.txt", { type: "text/plain" });
    fireEvent.drop(shell, { dataTransfer: { files: [dropped], types: ["Files"] } });
    expect(shell.dataset.composerState).toBe("open");
    expect(onAttachFiles).toHaveBeenCalledWith([dropped]);
  });

  it("saat streaming strip lipat menampilkan tombol Stop dan placeholder antre", async () => {
    const { container } = setup({ streaming: true, canStop: true, onStop: vi.fn(), onQueue: vi.fn() });
    await screen.findByRole("textbox");
    const shell = shellOf(container);
    expect(shell.dataset.composerState).toBe("collapsed");
    expect(screen.getByRole("button", { name: "Stop answer" })).toBeTruthy();
    expect(container.querySelector("[data-composer-strip-placeholder]")?.textContent).toBe("Queue a message for after this turn");
  });

  it("berlaku di side chat (variant='side')", async () => {
    const { container, onSend } = setup({
      variant: "side",
      modelConversationId: undefined,
      modeConversationId: undefined,
      placeholder: "Reply in side chat…",
    });
    const editor = await screen.findByRole("textbox");
    const shell = shellOf(container);
    expect(shell.dataset.composerState).toBe("collapsed");
    expect(container.querySelector("[data-composer-strip-placeholder]")?.textContent).toBe("Reply in side chat…");

    fireEvent.click(container.querySelector("[data-composer-strip-placeholder]")!);
    expect(shell.dataset.composerState).toBe("open");

    typeText(editor, "Tanya samping");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("Tanya samping"));
    await waitFor(() => expect(shell.dataset.composerState).toBe("collapsed"));
    expect(document.activeElement).toBe(editor);
  });

  it("CSS transisi 180ms (token --duration-composer) dua arah (grid-template-rows + opacity) dan mati saat prefers-reduced-motion", () => {
    const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");
    expect(css).toMatch(/--duration-composer:\s*180ms/);
    expect(css).toMatch(/\.composer-body\s*\{[\s\S]*grid-template-rows:\s*0fr[\s\S]*opacity:\s*0[\s\S]*grid-template-rows var\(--duration-composer\) var\(--ease-standard\)[\s\S]*opacity var\(--duration-composer\) var\(--ease-standard\)/);
    expect(css).toMatch(/\.composer-shell\[data-composer-state="open"\]\s+\.composer-body\s*\{[\s\S]*grid-template-rows:\s*1fr[\s\S]*opacity:\s*1/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*\.composer-body[\s\S]*transition:\s*none/);
  });
});
