// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/side-chat/api", async (orig) => ({
  ...(await orig<typeof import("@/lib/side-chat/api")>()),
  listSideChatTabs: vi.fn(async () => []),
  getSideChatPendingQuestion: vi.fn(async () => null),
  listSideQueue: vi.fn(async () => []),
}));

import { SideChatContent } from "@/components/side-chat-content";
import * as filePreview from "@/lib/file-preview";
import { emptyTab } from "@/lib/side-chat/model";
import { __devSeedSideChats } from "@/lib/side-chat/store";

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
  __devSeedSideChats([]);
});

function view() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SideChatContent conversationId="c1" sideChatId="s1" userName="User" />
    </QueryClientProvider>,
  );
}

describe("SideChatContent", () => {
  it("shows the deleted state when the server no longer has the tab", async () => {
    view();
    expect(await screen.findByText("This side chat was deleted.")).toBeTruthy();
  });

  it("renders the transcript of a loaded tab", async () => {
    __devSeedSideChats([
      { ...emptyTab("s1", "c1"), loaded: true, messages: [{ id: "u1", role: "user", text: "Why this?", createdAt: "2026-12-15T00:00:00Z" }] },
    ]);
    view();
    expect(await screen.findByText("Why this?")).toBeTruthy();
    expect(document.querySelector("[data-side-chat]")).not.toBeNull();
  });

  it("a file link opens with the side chat's own conversation", async () => {
    const open = vi.spyOn(filePreview, "openFileInTab").mockImplementation(() => {});
    window.works = { desktop: { files: {} } as never };
    __devSeedSideChats([
      { ...emptyTab("s1", "c1"), loaded: true, messages: [{ id: "a1", role: "assistant", text: "See [plan](docs/plan.md).", createdAt: "2026-12-15T00:00:00Z" }] },
    ]);
    view();
    fireEvent.click(await screen.findByRole("button", { name: "plan" }));
    expect(open).toHaveBeenCalledWith("docs/plan.md", expect.objectContaining({ conversationId: "c1" }));
    open.mockRestore();
    delete window.works;
  });
});
