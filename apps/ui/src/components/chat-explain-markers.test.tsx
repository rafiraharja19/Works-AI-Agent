// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { useRef } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { ChatExplainMarkers } from "@/components/chat-explain-markers";
import type { ChatMessage } from "@/lib/chat/types";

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
    expect(screen.getByRole("button", { name: "Copy explanation" })).toBeTruthy();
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
