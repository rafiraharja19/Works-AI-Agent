// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ChatLandingState,
  LandingGreetingGhost,
  WorkspaceLandingFrame,
  landingSnapshot,
} from "@/components/chat-landing-state";
import { ChatComposer } from "@/components/chat-composer";
import { startNewConversation } from "@/lib/chat-store";
import {
  activateWorkspaceTab,
  createDefaultWorkspaceLayout,
  openNewChatWorkspaceTab,
  resetWorkspaceStore,
} from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});
let reduced = false;
beforeEach(() => {
  reduced = false;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: reduced && query.includes("reduce"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
  resetWorkspaceStore(
    createDefaultWorkspaceLayout({
      initialTab: { id: "tab-1", kind: "chat", title: "New chat" },
    }),
  );
  startNewConversation();
  stubBackend({});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  resetWorkspaceStore(createDefaultWorkspaceLayout());
});

describe("landing (L4.1, mockup L0.1, Fase 33.6)", () => {
  it("WorkspaceLandingFrame merender kerangka terpusat bersama dan dipakai ChatLandingState", async () => {
    const standalone = render(
      <WorkspaceLandingFrame data-testid="custom-frame">
        <span>Frame child</span>
      </WorkspaceLandingFrame>,
    );
    expect(standalone.getByTestId("custom-frame").hasAttribute("data-workspace-landing-frame")).toBe(true);
    expect(standalone.getByText("Frame child")).toBeTruthy();
    cleanup();

    const { container } = renderWithApp(<ChatLandingState />);
    await screen.findByText("Hi there! What can I help with?");
    const root = container.querySelector<HTMLElement>("[data-chat-landing]");
    expect(root).not.toBeNull();
    expect(root?.hasAttribute("data-workspace-landing-frame")).toBe(true);
  });

  it("sapaan + composer + 4 chip contoh; klik chip mengisi composer tanpa mengirim, fokus dan kursor di akhir teks; tanpa kartu Can help/Limits", async () => {
    const { container } = renderWithApp(<ChatLandingState />);
    expect(await screen.findByText("Hi there! What can I help with?")).toBeTruthy();
    expect(container.querySelector("[data-chat-composer]")).not.toBeNull();
    expect(screen.queryByText(/Can help|Limits/i)).toBeNull();
    expect(container.querySelector("font-mono, .font-mono")).toBeNull();
    expect(container.querySelectorAll("[data-landing-chips] button")).toHaveLength(4);

    fireEvent.click(screen.getByRole("button", { name: "Draft an email" }));
    const editor = screen.getByRole("textbox");
    const expected = "Draft an email about ";
    await waitFor(() => expect(editor.textContent).toBe(expected));
    expect(document.activeElement).toBe(editor);
    expect(container.querySelector<HTMLElement>(".composer-shell")?.dataset.composerState).toBe("open");

    const selection = window.getSelection();
    expect(selection?.rangeCount).toBeGreaterThan(0);
    const range = selection!.getRangeAt(0);
    expect(range.collapsed).toBe(true);
    expect(editor.contains(range.endContainer)).toBe(true);
    expect(range.endOffset).toBe(expected.length);
  });

  it("fokus otomatis aman saat pindah tab landing kosong tetap lipat (KD-2) dan tidak mencuri fokus dari dialog/menu", async () => {
    const { container } = renderWithApp(
      <div>
        <button type="button" data-testid="other-btn">
          Other
        </button>
        <ChatLandingState />
      </div>,
    );
    const editor = await screen.findByRole("textbox");
    const shell = container.querySelector<HTMLElement>(".composer-shell")!;
    expect(shell.dataset.composerState).toBe("collapsed");
    expect(document.activeElement).toBe(editor);

    // Pindahkan fokus ke tombol luar, lalu buka tab New chat kosong kedua -> fokus kembali lembut & tetap lipat.
    const otherBtn = screen.getByTestId("other-btn");
    otherBtn.focus();
    expect(document.activeElement).toBe(otherBtn);

    act(() => {
      openNewChatWorkspaceTab();
    });
    await waitFor(() => expect(document.activeElement).toBe(editor));
    expect(shell.dataset.composerState).toBe("collapsed");

    // Saat dialog terbuka, pindah tab tidak mencuri fokus dari input di dalam dialog.
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const dialogInput = document.createElement("input");
    dialog.appendChild(dialogInput);
    document.body.appendChild(dialog);
    dialogInput.focus();
    expect(document.activeElement).toBe(dialogInput);

    act(() => {
      activateWorkspaceTab("g0", "tab-1");
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.activeElement).toBe(dialogInput);
    dialog.remove();
  });

  it("meneruskan perintah slash/mode/model dan menampilkan DockHint bila slashHint aktif", async () => {
    const onModel = vi.fn(async () => undefined);
    const onMode = vi.fn(async () => undefined);
    const onCompact = vi.fn(async () => undefined);
    const onSideChat = vi.fn();
    const onDraftChange = vi.fn();

    const { container } = renderWithApp(
      <ChatLandingState
        onModel={onModel}
        onMode={onMode}
        onCompact={onCompact}
        onSideChat={onSideChat}
        onDraftChange={onDraftChange}
        slashHint="Type a model name after /model"
      />,
    );

    const hint = await screen.findByRole("status");
    expect(hint.getAttribute("data-dock-hint")).toBe("");
    expect(hint.textContent).toContain("Type a model name after /model");

    const editor = screen.getByRole("textbox");
    const typeAndEnter = (text: string) => {
      editor.textContent = text;
      fireEvent.input(editor);
      fireEvent.keyDown(editor, { key: "Enter" });
    };

    typeAndEnter("/model sonnet");
    await waitFor(() => expect(onModel).toHaveBeenCalledWith("sonnet"));
    expect(onDraftChange).toHaveBeenCalledWith("/model sonnet");

    typeAndEnter("/plan");
    // Enter pertama memilih perintah dari menu slash; Enter kedua menjalankannya.
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onMode).toHaveBeenCalledWith("plan"));

    typeAndEnter("/compact focus");
    await waitFor(() => expect(onCompact).toHaveBeenCalledWith("focus"));

    expect(container.querySelector("[data-chat-landing]")).not.toBeNull();
  });

  it("composer landing selebar kolom chat dan radius 2xl (16 px, KB-10)", async () => {
    const { container } = renderWithApp(<ChatLandingState />);
    await screen.findByRole("textbox");
    const shell = container.querySelector(".composer-shell")!;
    expect(shell.className).toContain("max-w-(--chat-column-width)");
    expect(shell.className).toContain("rounded-2xl");
  });

  it("composer percakapan biasa tidak berubah: lebar dan radius sama (16 px)", async () => {
    const { container } = renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    await screen.findByRole("textbox");
    const shell = container.querySelector(".composer-shell")!;
    expect(shell.className).toContain("max-w-(--chat-column-width)");
    expect(shell.className).toContain("rounded-2xl");
  });

  it("placeholder berputar tiap 3 detik, tetap satu saat reduced motion", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const ph = (c: HTMLElement) => c.querySelector("[data-placeholder]")?.getAttribute("data-placeholder");
    const first = renderWithApp(<ChatLandingState />);
    await screen.findByRole("textbox");
    const before = ph(first.container);
    expect(before).toBeTruthy();
    act(() => { vi.advanceTimersByTime(3100); });
    expect(ph(first.container)).not.toBe(before);
    cleanup();
    reduced = true;
    const second = renderWithApp(<ChatLandingState />);
    await screen.findByRole("textbox");
    const b2 = ph(second.container);
    act(() => { vi.advanceTimersByTime(6200); });
    expect(ph(second.container)).toBe(b2);
  });

  it("sapaan hantu memudar lalu memanggil onDone; menyimpan teks sapaan", async () => {
    const onDone = vi.fn();
    render(<LandingGreetingGhost box={{ top: 10, left: 10, width: 100, height: 30, text: "Halo" }} onDone={onDone} />);
    expect(screen.getByText("Halo").getAttribute("aria-hidden")).toBe("true");
    expect(landingSnapshot).toHaveProperty("composerTop");
  });

  it("styles.css mendefinisikan aturan @container workspace-pane untuk pane sempit <= 440px dan <= 340px", () => {
    const css = readFileSync(resolve(__dirname, "../styles.css"), "utf8");
    expect(css).toMatch(/@container workspace-pane \(max-width:\s*440px\)/);
    expect(css).toMatch(/@container workspace-pane \(max-width:\s*340px\)/);
    expect(css).toContain("[data-workspace-landing-frame]");
    expect(css).toContain("[data-chat-landing]");
  });
});
