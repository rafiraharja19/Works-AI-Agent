// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { ChatDock } from "@/components/chat-dock";
import { ChatNotice } from "@/components/chat-notice";
import { DockHint } from "@/components/dock-hint";
import { ArrowUp } from "lucide-react";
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

afterEach(cleanup);

describe("ChatDock (14b.16a, K1)", () => {
  it("memuat anak, tombol jump hanya bila diminta, dan chip antrean yang bisa dihapus", async () => {
    const onJump = vi.fn();
    const onDequeue = vi.fn();
    renderWithApp(
      <ChatDock showJump onJump={onJump} queued={["pertanyaan lanjutan"]} onDequeue={onDequeue}>
        <p>isi dock</p>
      </ChatDock>,
    );
    expect(await screen.findByText("isi dock")).toBeTruthy();
    expect(document.querySelector("[data-dock]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Jump to latest" }));
    expect(onJump).toHaveBeenCalled();
    expect(screen.getByText("Queued: pertanyaan lanjutan")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove queued message" }));
    expect(onDequeue).toHaveBeenCalledWith(0);
  });

  it("tanpa jump dan tanpa antrean tidak merender keduanya", async () => {
    renderWithApp(
      <ChatDock showJump={false} onJump={() => undefined} queued={[]} onDequeue={() => undefined}>
        <p>x</p>
      </ChatDock>,
    );
    await screen.findByText("x");
    expect(screen.queryByRole("button", { name: "Jump to latest" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Queued messages" })).toBeNull();
  });

  it("urutan dock: pil Waiting satu-satunya, tepat di atas composer (R-dock, N14b-82)", async () => {
    renderWithApp(
      <ChatDock showJump={false} onJump={() => undefined} queued={[]} onDequeue={() => undefined} hint={<DockHint icon={ArrowUp} text="Waiting for your answer to continue" />}>
        <p>composer</p>
      </ChatDock>,
    );
    const pill = await screen.findByText("Waiting for your answer to continue");
    expect(screen.getAllByText(/Waiting for your answer/)).toHaveLength(1);
    const dock = document.querySelector("[data-dock]")!;
    const order = [...dock.querySelectorAll("[data-dock-hint], p")].map((el) => el.textContent);
    expect(order).toEqual(["Waiting for your answer to continue", "composer"]);
    expect(pill.closest("[role=status]")).not.toBeNull();
  });

  it("chip styleBar muat bersama banner batas belanja 22.6-d di atas composer (25.10)", async () => {
    renderWithApp(
      <ChatDock
        showJump={false}
        onJump={() => undefined}
        queued={[]}
        onDequeue={() => undefined}
        notice={<ChatNotice kind="budget" onRaiseLimit={() => undefined} />}
        styleBar={<div data-style-bar="">Style chip</div>}
      >
        <p>composer</p>
      </ChatDock>,
    );
    expect(await screen.findByText(/Monthly budget reached/)).toBeTruthy();
    expect(screen.getByText("Style chip")).toBeTruthy();
    const dock = document.querySelector("[data-dock]")!;
    const order = [...dock.querySelectorAll("[data-notice], [data-style-bar], p")].map((el) => el.getAttribute("data-notice") ?? el.textContent);
    expect(order).toEqual(["budget", "Style chip", "composer"]);
  });

  it("komposer chat tidak lagi absolut dan halaman chat tidak punya tombol jump absolut (I7.1)", () => {
    const composer = readFileSync(new NodeURL("./chat-composer.tsx", import.meta.url), "utf8");
    expect(composer.includes("absolute inset-x-0 bottom-0")).toBe(false);
    const page = readFileSync(new NodeURL("../routes/chat.tsx", import.meta.url), "utf8");
    expect(page.includes("absolute bottom-24")).toBe(false);
  });
});

describe("antrean pesan saat agent bekerja (AS-32)", () => {
  async function setup(streaming: boolean) {
    const onSend = vi.fn(async () => true);
    const onQueue = vi.fn();
    renderWithApp(<ChatComposer streaming={streaming} canStop={streaming} attachments={[]} prefill={null} onSend={onSend} onQueue={onQueue} />);
    return { onSend, onQueue, editor: await screen.findByRole("textbox") };
  }
  const type = (editor: HTMLElement, text: string) => {
    editor.textContent = text;
    fireEvent.input(editor);
  };

  it("saat streaming, Enter mengantre pesan dan tidak mengirim", async () => {
    const { onSend, onQueue, editor } = await setup(true);
    expect(editor.getAttribute("aria-label")).toBe("Queue a message for after this turn");
    type(editor, "tolong tambahkan tes");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onQueue).toHaveBeenCalledWith("tolong tambahkan tes"));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("tanpa streaming, Enter mengirim seperti biasa", async () => {
    const { onSend, onQueue, editor } = await setup(false);
    type(editor, "halo");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("halo"));
    expect(onQueue).not.toHaveBeenCalled();
  });
});
