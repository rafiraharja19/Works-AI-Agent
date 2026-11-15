// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { consumePrefillAppend, setChatPrefill } from "@/lib/chat-store";
import { useSideChatWindowReturn } from "@/lib/side-chat/window-bridge";

afterEach(() => {
  delete (window as unknown as { works?: unknown }).works;
});

describe("R1: Send to main chat meneruskan teks ke composer", () => {
  it("teks dari proses utama diteruskan ke callback; tanpa teks tidak memanggilnya; penutupan jendela tidak pernah meneruskan", () => {
    let sentToMain: ((tabId: string, text?: string) => void) | undefined;
    let closed: ((tabId: string) => void) | undefined;
    (window as unknown as { works: unknown }).works = { desktop: { onSideChatSentToMain: (l: typeof sentToMain) => ((sentToMain = l), () => {}), onSideChatWindowClosed: (l: typeof closed) => ((closed = l), () => {}) } };
    const onText = vi.fn();
    renderHook(() => useSideChatWindowReturn(onText));
    sentToMain!("tab-1", "isi jawaban");
    expect(onText).toHaveBeenCalledWith("isi jawaban");
    onText.mockClear();
    sentToMain!("tab-1");
    closed!("tab-1");
    expect(onText).not.toHaveBeenCalled();
  });

  it("prefill dengan append: bendera dibaca sekali lalu hilang", () => {
    setChatPrefill("a", { append: true });
    expect(consumePrefillAppend()).toBe(true);
    expect(consumePrefillAppend()).toBe(false);
    setChatPrefill("b");
    expect(consumePrefillAppend()).toBe(false);
    setChatPrefill(null);
  });
});
