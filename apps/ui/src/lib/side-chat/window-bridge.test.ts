// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const store = vi.hoisted(() => ({ activateSideChatTab: vi.fn(), setSideChatPanelOpen: vi.fn() }));
vi.mock("./store", () => store);

import { useSideChatWindowReturn } from "./window-bridge";

afterEach(() => {
  delete (window as unknown as { works?: unknown }).works;
  vi.clearAllMocks();
});

test("tab kembali ke panel saat jendela OS ditutup atau dikembalikan; listener dilepas saat unmount", () => {
  const listeners: Record<string, (id: string) => void> = {};
  const off = vi.fn();
  (window as unknown as { works: unknown }).works = {
    desktop: {
      onSideChatWindowClosed: (l: (id: string) => void) => ((listeners.closed = l), off),
      onSideChatSentToMain: (l: (id: string) => void) => ((listeners.sent = l), off),
    },
  };
  const { unmount } = renderHook(() => useSideChatWindowReturn());
  listeners.closed!("t1");
  expect(store.activateSideChatTab).toHaveBeenLastCalledWith("t1");
  expect(store.setSideChatPanelOpen).toHaveBeenLastCalledWith(true);
  listeners.sent!("t2");
  expect(store.activateSideChatTab).toHaveBeenLastCalledWith("t2");
  unmount();
  expect(off).toHaveBeenCalledTimes(2);
});

test("tanpa jembatan Electron (browser biasa): tidak terjadi apa-apa", () => {
  expect(() => renderHook(() => useSideChatWindowReturn())).not.toThrow();
});
