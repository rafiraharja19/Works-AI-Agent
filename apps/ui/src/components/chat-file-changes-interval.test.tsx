// @vitest-environment jsdom
import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatFileChanges } from "@/components/chat-file-changes";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** Mengunci N14b-91: kartu Changes menyegarkan daftar tiap 5 detik hanya selama giliran berjalan. */
describe("ChatFileChanges: interval segar", () => {
  const listCalls = (calls: { key: string }[]) => calls.filter((call) => call.key === "GET /api/checkpoints").length;

  it("pending=true: polling tepat tiap 5 detik, bukan lebih cepat", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = stubBackend({ "GET /api/checkpoints": { turns: [] } });
    renderWithApp(<ChatFileChanges conversationId="c1" pending variant="card" />, "/chat");
    await waitFor(() => expect(listCalls(calls)).toBe(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4500);
    });
    expect(listCalls(calls)).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    await waitFor(() => expect(listCalls(calls)).toBe(2));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    await waitFor(() => expect(listCalls(calls)).toBe(3));
  });

  it("pending=false: tidak polling", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = stubBackend({ "GET /api/checkpoints": { turns: [] } });
    renderWithApp(<ChatFileChanges conversationId="c1" pending={false} variant="card" />, "/chat");
    await waitFor(() => expect(listCalls(calls)).toBeGreaterThanOrEqual(1));
    const before = listCalls(calls);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16000);
    });
    expect(listCalls(calls)).toBe(before);
  });
});
