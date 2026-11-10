// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { useRef } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatExplainMarkers } from "@/components/chat-explain-markers";
import { findPhraseRange } from "@/lib/explain-anchor";
import type { ChatMessage } from "@/lib/chat/types";

const mocks = vi.hoisted(() => ({ del: vi.fn(async () => true), remove: vi.fn() }));
vi.mock("@/lib/explain-notes-api", () => ({ deleteExplainNote: mocks.del }));
vi.mock("@/lib/chat-store", () => ({ removeExplainNote: mocks.remove }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

const note = { id: "n1", blockIndex: 1, anchorQuote: "kecepatan adalah jarak dibagi waktu tempuh", kind: "reason" as const, title: "Why divide by time", body: "Speed is **distance per time**." };
const message = { id: "m1", role: "bot", content: "x", streaming: false, explainNotes: [note] } as unknown as ChatMessage;

function Harness({ messages }: { messages: ChatMessage[] }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} data-chat-column>
      <div id="msg-m1">
        <div className="chat-prose">
          <p>Pengantar singkat tentang gerak.</p>
          <p>Kecepatan adalah jarak dibagi waktu tempuh.</p>
        </div>
      </div>
      <ChatExplainMarkers messages={messages} contentRef={ref} />
    </div>
  );
}

/** 14b.5a: catatan Explain = penanda sebaris + popover; tanpa gutter dan tanpa pergeseran kolom (I9.1). */
describe("Explain markers", () => {
  it("puts a marker button at the end of the matching paragraph and opens the note in a popover", async () => {
    const { container } = render(<Harness messages={[message]} />);
    const paragraphs = container.querySelectorAll(".chat-prose p");
    await waitFor(() => expect(paragraphs[1]!.querySelector("[data-explain-marker]")).not.toBeNull());
    expect(paragraphs[0]!.querySelector("[data-explain-marker]")).toBeNull();
    const marker = screen.getByRole("button", { name: /Why: Why divide by time/ });
    fireEvent.click(marker);
    expect(await screen.findByText("Why divide by time", { selector: "h3" })).toBeTruthy();
    expect(screen.getByText("Why", { selector: "div" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete note" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Explain again/ })).toBeNull();
  });

  it("underlines the anchor phrase through the Highlight API without touching the text DOM", async () => {
    const set = vi.fn();
    class FakeHighlight {
      ranges: Range[];
      constructor(...ranges: Range[]) {
        this.ranges = ranges;
      }
    }
    vi.stubGlobal("CSS", { highlights: { set, delete: vi.fn() } });
    vi.stubGlobal("Highlight", FakeHighlight);
    try {
      const { container } = render(<Harness messages={[message]} />);
      await waitFor(() => expect(set).toHaveBeenCalled());
      const highlight = set.mock.calls.at(-1)![1] as FakeHighlight;
      expect(set.mock.calls.at(-1)![0]).toBe("explain-note");
      expect(highlight.ranges[0]!.toString()).toBe("Kecepatan adalah jarak dibagi waktu tempuh");
      expect(container.querySelector(".chat-prose p:nth-child(2)")!.firstChild!.textContent).toBe("Kecepatan adalah jarak dibagi waktu tempuh.");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("Delete note calls the API, drops the note from the store and closes the popover", async () => {
    render(<Harness messages={[message]} />);
    fireEvent.click(await screen.findByRole("button", { name: /Why: Why divide by time/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete note" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith("m1", "n1"));
    expect(mocks.del).toHaveBeenCalledWith("m1", "n1");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Delete note" })).toBeNull());
  });

  it("keeps the note when the delete request fails", async () => {
    mocks.del.mockResolvedValueOnce(false);
    mocks.remove.mockClear();
    render(<Harness messages={[message]} />);
    fireEvent.click(await screen.findByRole("button", { name: /Why: Why divide by time/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete note" }));
    await waitFor(() => expect(mocks.del).toHaveBeenCalled());
    expect(mocks.remove).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete note" })).toBeTruthy();
  });

  it("shows nothing while the message is still streaming, and nothing for notes that match no block", async () => {
    const streaming = { ...message, streaming: true } as ChatMessage;
    const stray = { ...message, explainNotes: [{ ...note, anchorQuote: "teks yang tidak ada sama sekali di jawaban" }] } as ChatMessage;
    const first = render(<Harness messages={[streaming]} />);
    await Promise.resolve();
    expect(first.container.querySelector("[data-explain-marker]")).toBeNull();
    first.unmount();
    const second = render(<Harness messages={[stray]} />);
    await Promise.resolve();
    expect(second.container.querySelector("[data-explain-marker]")).toBeNull();
  });

  it("does not re-render in a loop when the same messages are re-rendered (no layout feedback)", async () => {
    const { container, rerender } = render(<Harness messages={[message]} />);
    await waitFor(() => expect(container.querySelector("[data-explain-marker]")).not.toBeNull());
    for (let i = 0; i < 5; i++) rerender(<Harness messages={[message]} />);
    expect(container.querySelectorAll("[data-explain-marker]")).toHaveLength(1);
  });
});

describe("crash #185 guard (I9.1)", () => {
  const read = (path: string) => readFileSync(new NodeURL(path, import.meta.url), "utf8");

  it("the gutter and its column shift are gone", () => {
    expect(existsSync(new NodeURL("./chat-explain-gutter.tsx", import.meta.url))).toBe(false);
    expect(existsSync(new NodeURL("../lib/explain-gutter.ts", import.meta.url))).toBe(false);
    const route = read("../routes/chat.tsx");
    expect(route).not.toContain("explainShift");
    expect(route).not.toContain("ChatExplainGutter");
    expect(route).not.toMatch(/translateX\(-\$\{/);
  });

  it("the markers component never reads layout geometry or sets state from it", () => {
    const source = read("./chat-explain-markers.tsx");
    expect(source).not.toContain("getBoundingClientRect");
    expect(source).not.toContain("useLayoutEffect");
    expect(source).not.toContain("transform");
  });
});

describe("findPhraseRange", () => {
  it("finds a phrase across inline markup and returns null when absent", () => {
    const block = document.createElement("p");
    block.innerHTML = "Lihat <strong>kecepatan</strong> adalah jarak, bukan massa.";
    expect(findPhraseRange(block, "kecepatan adalah jarak")?.toString()).toBe("kecepatan adalah jarak");
    expect(findPhraseRange(block, "kalimat yang tidak pernah ada")).toBeNull();
  });
});
