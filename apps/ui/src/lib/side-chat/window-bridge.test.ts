// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const store = vi.hoisted(() => ({
  activateSideChatTab: vi.fn(),
  setSideChatPanelOpen: vi.fn(),
  attachSideChatTab: vi.fn(),
  detachSideChatTab: vi.fn(),
  getSideChat: vi.fn(() => ({ conversationId: "c1" })),
}));
vi.mock("./store", () => store);

import { useSideChatWindowReturn, writeWindowHandoff } from "./window-bridge";

afterEach(() => {
  localStorage.clear();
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

test("serah-terima dari jendela OS: tab beserta pesan barunya dipasang lagi di panel", () => {
  const listeners: Record<string, (id: string) => void> = {};
  (window as unknown as { works: unknown }).works = {
    desktop: { onSideChatWindowClosed: (l: (id: string) => void) => ((listeners.closed = l), () => undefined), onSideChatSentToMain: () => () => undefined },
  };
  const tab = { id: "t1", messages: [{ id: "m", role: "user", text: "baru", createdAt: "t" }], pending: true };
  writeWindowHandoff("t1", { conversationId: "c1", tab: tab as never });
  renderHook(() => useSideChatWindowReturn());
  listeners.closed!("t1");
  expect(store.attachSideChatTab).toHaveBeenCalledWith(expect.objectContaining({ id: "t1", pending: false, messages: tab.messages }));
  expect(localStorage.getItem("works.sideChatWindow.t1")).toBeNull();
});
