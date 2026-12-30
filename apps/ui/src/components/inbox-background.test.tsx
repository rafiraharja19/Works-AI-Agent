// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { InboxPage } from "@/components/inbox-page";
import { parseBgCommand } from "@/lib/bg-command";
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

describe("parseBgCommand", () => {
  it("reads the task after /bg", () => {
    expect(parseBgCommand("/bg tidy my downloads folder")).toEqual({ instruction: "tidy my downloads folder" });
    expect(parseBgCommand("  /BG  summarise the notes ")).toEqual({ instruction: "summarise the notes" });
  });
  it("is a command without text so the composer can show the usage hint", () => {
    expect(parseBgCommand("/bg")).toEqual({});
    expect(parseBgCommand("/bg   ")).toEqual({});
  });
  it("ignores other text and similar names", () => {
    expect(parseBgCommand("/bgx run")).toBeNull();
    expect(parseBgCommand("please /bg run")).toBeNull();
  });
});

describe("/bg in the composer", () => {
  async function setup(onBackground?: (instruction?: string) => Promise<void>) {
    const onSend = vi.fn(async () => true);
    renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={onSend} onBackground={onBackground} />);
    return { onSend, editor: await screen.findByRole("textbox") };
  }
  const type = (editor: HTMLElement, text: string) => {
    editor.textContent = text;
    window.getSelection()!.selectAllChildren(editor);
    window.getSelection()!.collapseToEnd(); // caret di ujung, seperti mengetik
    fireEvent.input(editor);
  };

  it("offers the command only when the composer can handle it", async () => {
    const withHandler = await setup(async () => undefined);
    type(withHandler.editor, "/");
    expect(await screen.findByRole("option", { name: /bg\s*run a task in the background/ })).toBeTruthy();
    cleanup();
    const without = await setup();
    type(without.editor, "/");
    expect(screen.queryByRole("option", { name: /bg\s*run a task/ })).toBeNull();
  });

  it("runs the command instead of sending it as a message", async () => {
    const onBackground = vi.fn(async () => undefined);
    const { onSend, editor } = await setup(onBackground);
    type(editor, "/bg clean up the notes");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onBackground).toHaveBeenCalledWith("clean up the notes"));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sends the literal text when there is no handler", async () => {
    const { onSend, editor } = await setup();
    type(editor, "/bg x");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("/bg x"));
  });
});

const item = (over: Record<string, unknown>) => ({ id: "background:b1", kind: "background", title: "Background task: Tidy notes", detail: "Finished", created_at: "2026-10-25T01:00:00+00:00", actionable: true, link: { route: "chat", conversation: "c9" }, background_id: "b1", ...over });

describe("Inbox: background tasks", () => {
  it("lists a finished task as waiting and lets you mark it as read", async () => {
    const calls = stubBackend({ "GET /api/inbox": { count: 1, items: [item({})] }, "POST /api/background/b1/seen": {} });
    renderWithApp(<InboxPage />);
    expect(await screen.findByText("Background task: Tidy notes")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mark as read" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/background/b1/seen")).toBe(true));
  });

  it("shows running tasks in their own section without a mark-as-read button", async () => {
    stubBackend({ "GET /api/inbox": { count: 0, items: [item({ actionable: false, detail: "Running", id: "background:b2", background_id: "b2", title: "Background task: Long job" })] } });
    renderWithApp(<InboxPage />);
    expect(await screen.findByText("Running in the background")).toBeTruthy();
    expect(screen.getByText("Background task: Long job")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark as read" })).toBeNull();
    expect(screen.getByText("Nothing is waiting for you.")).toBeTruthy();
  });
});
