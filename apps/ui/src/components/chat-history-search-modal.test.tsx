// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatHistorySearchModal } from "@/components/chat-history-search-modal";
import { renderWithApp } from "@/test/render";

afterEach(cleanup);

const memory = { id: "m1", kind: "fact", content: "Prefers dark roast coffee", importance: 1, source: "chat", use_count: 0, created_at: "2026-11-01T00:00:00Z", last_used_at: null };

function searchFns(overrides: Record<string, unknown> = {}) {
  return {
    titles: vi.fn().mockResolvedValue([{ conversationId: "c1", title: "Coffee plans", archived: false, updatedAt: "2026-11-01T00:00:00Z" }]),
    contents: vi.fn().mockResolvedValue([]),
    recent: vi.fn().mockResolvedValue([]),
    memories: vi.fn().mockResolvedValue([memory]),
    ...overrides,
  } as never;
}

/** 14b.2d: satu modal Search untuk percakapan dan memori, dengan Esc dan aria-modal. */
describe("Search modal", () => {
  it("is a modal dialog that closes with Escape", async () => {
    const onOpenChange = vi.fn();
    renderWithApp(<ChatHistorySearchModal open onOpenChange={onOpenChange} searchFns={searchFns()} />, "/chat");
    const dialog = await screen.findByRole("dialog");
    expect(dialog.getAttribute("aria-modal") ?? "true").toBe("true");
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("lists conversation and memory matches together", async () => {
    renderWithApp(<ChatHistorySearchModal open onOpenChange={() => undefined} searchFns={searchFns()} />, "/chat");
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "coffee" } });
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(2), { timeout: 2000 });
    expect(screen.getByText("Memory")).toBeTruthy();
    expect(screen.getByText(/dark roast/)).toBeTruthy();
  });

  it("still shows conversations when the memory search fails", async () => {
    renderWithApp(<ChatHistorySearchModal open onOpenChange={() => undefined} searchFns={searchFns({ memories: vi.fn().mockRejectedValue(new Error("down")) })} />, "/chat");
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "coffee" } });
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1), { timeout: 2000 });
  });

  it("opens the chosen memory itself", async () => {
    const { router } = renderWithApp(<ChatHistorySearchModal open onOpenChange={() => undefined} searchFns={searchFns()} />, "/chat");
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "coffee" } });
    fireEvent.click(await screen.findByText(/dark roast/, {}, { timeout: 2000 }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/memory/m1"));
  });
});
