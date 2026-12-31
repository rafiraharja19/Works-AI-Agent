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

async function setup(onModel?: (arg?: string) => Promise<void>) {
  const onSend = vi.fn(async () => true);
  renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onModel={onModel} />);
  return { onSend, editor: await screen.findByRole("textbox") };
}

function type(editor: HTMLElement, text: string) {
  editor.textContent = text;
  window.getSelection()!.selectAllChildren(editor);
  window.getSelection()!.collapseToEnd(); // caret di ujung, seperti mengetik
  fireEvent.input(editor);
}

describe("/model in the composer", () => {
  it("offers the command only when the composer can handle it", async () => {
    const withHandler = await setup(async () => undefined);
    type(withHandler.editor, "/");
    expect(await screen.findByRole("option", { name: /model\s*choose the model for this chat/ })).toBeTruthy();
    cleanup();
    const without = await setup();
    type(without.editor, "/");
    expect(screen.queryByRole("option", { name: /model\s*choose the model for this chat/ })).toBeNull();
  });

  it("runs the command with the model name instead of sending it", async () => {
    const onModel = vi.fn(async () => undefined);
    const { onSend, editor } = await setup(onModel);
    type(editor, "/model sonnet");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onModel).toHaveBeenCalledWith("sonnet"));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sends the literal text when the composer has no handler", async () => {
    const { onSend, editor } = await setup();
    type(editor, "/model");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("/model"));
  });
});
