// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatBubble } from "@/components/chat-markdown";
import { ChatComposer } from "@/components/chat-composer";
import { renderWithApp } from "@/test/render";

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

describe("ChatBubble (14b.10a-3)", () => {
  it("bubble pengguna abu, rounded-2xl, maksimum 80%, tanpa ekor", async () => {
    renderWithApp(<ChatBubble role="user">Halo</ChatBubble>);
    const bubble = await screen.findByText("Halo");
    expect(bubble.className).toContain("bg-surface-2");
    expect(bubble.className).toContain("rounded-2xl");
    expect(bubble.className).toContain("max-w-[80%]");
    expect(bubble.className).not.toContain("rounded-br-sm");
  });

  it("bubble pengguna yang gagal tampil dengan gaya bahaya dan role alert", async () => {
    renderWithApp(<ChatBubble role="user" error>Gagal</ChatBubble>);
    const bubble = await screen.findByRole("alert");
    expect(bubble.className).toContain("bg-status-danger-bg");
    expect(bubble.className).not.toContain("bg-surface-2");
  });

  it("jawaban AI tidak lagi memakai pill", async () => {
    renderWithApp(<ChatBubble role="bot">Jawaban</ChatBubble>);
    await screen.findByText("Jawaban");
    expect(screen.queryByText("Works")).toBeNull();
  });

  it("label pencarian lokal tetap tampil", async () => {
    renderWithApp(<ChatBubble role="bot" source="local">Hasil</ChatBubble>);
    await screen.findByText("Hasil");
    expect(document.body.textContent).toContain("Search result");
  });
});

describe("ChatComposer kontrol (14b.10a-1)", () => {
  it("tombol kirim 32 px rounded-md", async () => {
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    const send = await screen.findByRole("button", { name: "Send" });
    expect(send.className).toContain("size-8");
    expect(send.className).toContain("rounded-md");
    expect(send.className).not.toContain("rounded-full");
  });
});

describe("ChatComposer suara (14b.10a-6)", () => {
  it("tanpa dukungan suara: tombol kirim selalu ada dan ikon mikrofon disembunyikan", async () => {
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    await screen.findByRole("button", { name: "Send" });
    expect(screen.queryByRole("button", { name: /voice|dictat|microphone/i })).toBeNull();
  });

  it("dengan dukungan suara: mikrofon berdiri sendiri di samping tombol kirim (14b.10a-R)", async () => {
    vi.stubGlobal("webkitSpeechRecognition", class {});
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    const editor = await screen.findByRole("textbox");
    expect(screen.getByRole("button", { name: "Voice input" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    editor.textContent = "halo";
    fireEvent.input(editor);
    await waitFor(() => expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByRole("button", { name: "Voice input" })).toBeTruthy();
  });
});
