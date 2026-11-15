// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { stubBackend } from "@/test/render";

const notifyError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notify", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/notify")>()), notify: { error: notifyError, undo: vi.fn() } }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Element.prototype.scrollTo ??= () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  notifyError.mockClear();
});

async function setup() {
  // Perintah slash hanya tersambung di percakapan berjalan (composer landing mengirim teksnya apa adanya), jadi muat satu percakapan.
  vi.stubEnv("VITE_CONVERSATION_TREE", "false");
  const now = "2026-11-15T00:00:00Z";
  const conversation = { id: "c1", title: "Tes", archived: false, pinned: false, unread: false, ai_status: "idle", ai_status_at: now, running_summary: null, summary_upto: null, last_message_at: now, created_at: now, updated_at: now };
  const row = (id: string, role: string, content: string) => ({ id, conversation_id: "c1", role, content, artifacts: null, attachments: null, images: null, image_url: null, model: null, response_protocol_version: 1, route: null, segments: null, sources: null, stages: null, created_at: now });
  stubBackend({ "GET /api/conversations/latest": { conversation }, "GET /api/conversations/c1/messages": { messages: [row("m1", "user", "Halo"), row("m2", "assistant", "Hai")] } });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ["/chat"] }) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByText("Hai", undefined, { timeout: 15_000 });
  return screen.findByRole("textbox");
}

const run = (editor: HTMLElement, text: string) => {
  editor.textContent = text;
  fireEvent.input(editor);
  fireEvent.keyDown(editor, { key: "Enter" }); // Enter pertama memilih entri menu slash,
  fireEvent.keyDown(editor, { key: "Enter" }); // yang kedua mengirim perintahnya.
};

describe("slash commands without an argument", () => {
  it.each([
    ["/model", "Type a model name after /model"],
    ["/goal", "Type a goal after /goal"],
    ["/learn", "Type a folder or URL after /learn"],
    ["/bg", "Type a task after /bg"],
  ])("%s shows a DockHint, no toast, and the hint goes away when typing", async (command, text) => {
    const editor = await setup();
    run(editor, command);
    const hint = await waitFor(() => {
      const el = document.querySelector("[data-dock-hint]");
      expect(el?.textContent).toBe(text);
      return el;
    });
    expect(hint?.getAttribute("role")).toBe("status");
    expect(notifyError).not.toHaveBeenCalled();
    editor.textContent = "a";
    fireEvent.input(editor);
    await waitFor(() => expect(document.querySelector("[data-dock-hint]")).toBeNull());
  }, 30_000);
});
