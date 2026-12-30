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

async function setup(onLearn?: (source?: string) => Promise<void>) {
  const onSend = vi.fn(async () => true);
  renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onLearn={onLearn} />);
  return { onSend, editor: await screen.findByRole("textbox") };
}

function type(editor: HTMLElement, text: string) {
  editor.textContent = text;
  window.getSelection()!.selectAllChildren(editor);
  window.getSelection()!.collapseToEnd(); // caret di ujung, seperti mengetik
  fireEvent.input(editor);
}

describe("/learn in the composer", () => {
  it("offers the command only when the composer can handle it", async () => {
    const withHandler = await setup(async () => undefined);
    type(withHandler.editor, "/");
    expect(await screen.findByRole("option", { name: /learn\s*learn a skill from a folder or web page/ })).toBeTruthy();
    cleanup();
    const without = await setup();
    type(without.editor, "/");
    expect(screen.queryByRole("option", { name: /learn\s*learn a skill/ })).toBeNull();
  });

  it("runs the command with the source instead of sending it as a message", async () => {
    const onLearn = vi.fn(async () => undefined);
    const { onSend, editor } = await setup(onLearn);
    type(editor, "/learn https://example.com/guide");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onLearn).toHaveBeenCalledWith("https://example.com/guide"));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sends the literal text when the composer has no handler", async () => {
    const { onSend, editor } = await setup();
    type(editor, "/learn x");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("/learn x"));
  });
});
