// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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

afterEach(cleanup);

async function setup(onCompact?: (focus?: string) => Promise<void>) {
  const onSend = vi.fn(async () => true);
  renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onCompact={onCompact} />);
  const editor = await screen.findByRole("textbox");
  return { onSend, editor };
}

async function type(editor: HTMLElement, text: string) {
  editor.textContent = text;
  window.getSelection()!.selectAllChildren(editor);
  window.getSelection()!.collapseToEnd(); // caret di ujung, seperti mengetik
  fireEvent.input(editor);
}

describe("/compact in the composer", () => {
  it("offers the command only when the composer can handle it", async () => {
    const withHandler = await setup(async () => undefined);
    await type(withHandler.editor, "/");
    expect(await screen.findByRole("option", { name: /compact\s*summarize earlier messages/ })).toBeTruthy();
    cleanup();
    const without = await setup();
    await type(without.editor, "/");
    expect(screen.queryByRole("option", { name: /compact\s*summarize earlier messages/ })).toBeNull();
  });

  it("runs the command instead of sending it, with the focus text", async () => {
    const onCompact = vi.fn(async () => undefined);
    const { onSend, editor } = await setup(onCompact);
    await type(editor, "/compact fokus ke anggaran");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onCompact).toHaveBeenCalledWith("fokus ke anggaran"));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sends the literal text when the composer has no handler", async () => {
    const { onSend, editor } = await setup();
    await type(editor, "/compact");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("/compact"));
  });

  it("hands /compact to the handler while the agent is busy, and neither queues nor clears it", async () => {
    const onCompact = vi.fn(async () => undefined);
    const onQueue = vi.fn();
    const onSend = vi.fn(async () => true);
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onCompact={onCompact} onQueue={onQueue} streaming />);
    const editor = await screen.findByRole("textbox");
    await type(editor, "/compact fokus");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onCompact).toHaveBeenCalledWith("fokus"));
    expect(onQueue).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
    // Draf tetap "/compact fokus": perintahnya digambar sebagai chip (38.2a).
    expect(editor.querySelector("[data-composer-chip]")?.getAttribute("data-composer-chip")).toBe("/compact ");
    expect(editor.textContent).toBe("Command: compactfokus");
  });
});
