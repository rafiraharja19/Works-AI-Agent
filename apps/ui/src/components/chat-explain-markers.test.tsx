// @vitest-environment jsdom
import { existsSync, readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { useRef } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatExplainMarkers } from "@/components/chat-explain-markers";
import { findPhraseRange } from "@/lib/explain-anchor";
import { parseExplainNotes } from "@/lib/explain-notes";
import type { ChatMessage } from "@/lib/chat/types";

const mocks = vi.hoisted(() => ({
  del: vi.fn(async () => true),
  remove: vi.fn(),
  create: vi.fn(),
  again: vi.fn(),
  upsert: vi.fn(),
}));
vi.mock("@/lib/explain-notes-api", () => ({ deleteExplainNote: mocks.del, createExplainNote: mocks.create, againExplainNote: mocks.again }));
vi.mock("@/lib/chat-store", () => ({ removeExplainNote: mocks.remove, upsertExplainNote: mocks.upsert }));

beforeAll(() => {
  // jsdom has no layout: give selections a fixed rect for the toolbar.
  Range.prototype.getBoundingClientRect = () => ({ left: 20, top: 60, right: 120, bottom: 80, width: 100, height: 20, x: 20, y: 60, toJSON: () => ({}) });
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

const version = (title: string, body: string, createdAt: string | null = null) => ({ kind: "reason" as const, title, body, createdAt });
const note = {
  id: "n1",
  blockIndex: 1,
  anchorQuote: "kecepatan adalah jarak dibagi waktu tempuh",
  kind: "reason" as const,
  title: "Why divide by time",
  body: "Speed is **distance per time**.",
  origin: "auto" as const,
  versions: [version("Why divide by time", "Speed is **distance per time**.")],
  current: 0,
};
const message = { id: "m1", role: "bot", content: "x", streaming: false, explainNotes: [note] } as unknown as ChatMessage;

function Harness({ messages, underline }: { messages: ChatMessage[]; underline?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} data-chat-column>
      <div id="msg-m1">
        <div className="chat-prose">
          <p>Pengantar singkat tentang gerak.</p>
          <p>Kecepatan adalah jarak dibagi waktu tempuh.</p>
        </div>
      </div>
      <ChatExplainMarkers messages={messages} contentRef={ref} underline={underline} />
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
    expect(screen.getByText("Explained by Works")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete note" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Explain again" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next version" })).toBeNull(); // satu versi: tanpa navigasi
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

  it("draws no underline when Margin Explain is off, and keeps the marker as the way in", async () => {
    const set = vi.fn();
    const del = vi.fn();
    vi.stubGlobal("CSS", { highlights: { set, delete: del } });
    vi.stubGlobal("Highlight", class {});
    try {
      const { container } = render(<Harness messages={[message]} underline={false} />);
      await waitFor(() => expect(del).toHaveBeenCalled());
      expect(set).not.toHaveBeenCalled();
      expect(container.querySelector("[data-explain-marker]")).not.toBeNull();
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

describe("Explain again + versions (7.9b)", () => {
  const withVersions = {
    ...note,
    versions: [version("First", "Body one."), version("Second", "Body two.", new Date().toISOString()), version("Third", "Body three.")],
    current: 1,
    title: "Second",
    body: "Body two.",
  };
  const open = async (m: ChatMessage) => {
    render(<Harness messages={[m]} />);
    fireEvent.click(await screen.findByRole("button", { name: /Why: / }));
  };

  it("shows the active version with '2 of 3' navigation and steps through versions", async () => {
    await open({ ...message, explainNotes: [withVersions] } as ChatMessage);
    expect(await screen.findByText("Second", { selector: "h3" })).toBeTruthy();
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(screen.getByText(/Explained by Works · just now/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next version" }));
    expect(screen.getByText("Third", { selector: "h3" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next version" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(screen.getByText("First", { selector: "h3" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Previous version" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Explain again shows the loading state and stores the new note", async () => {
    let finish: (value: unknown) => void = () => {};
    mocks.again.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await open(message);
    fireEvent.click(screen.getByRole("button", { name: "Explain again" }));
    expect(await screen.findByText("Explaining\u2026")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Delete note" })).toBeNull();
    finish({ ok: true, note: { ...note, versions: [note.versions[0]!, version("Fresh", "New body.")], current: 1, title: "Fresh", body: "New body." } });
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledWith("m1", expect.objectContaining({ id: "n1", current: 1 })));
    expect(mocks.again).toHaveBeenCalledWith("m1", "n1");
  });

  it("an updated note (new version from the store) replaces the one shown in the open popover", async () => {
    const { rerender } = render(<Harness messages={[message]} />);
    fireEvent.click(await screen.findByRole("button", { name: /Why: / }));
    expect(screen.queryByText("1 of 2")).toBeNull();
    const updated = { ...note, versions: [note.versions[0]!, version("Fresh", "New body.")], current: 1, title: "Fresh", body: "New body." };
    rerender(<Harness messages={[{ ...message, explainNotes: [updated] } as ChatMessage]} />);
    expect(await screen.findByText("2 of 2")).toBeTruthy();
    expect(screen.getByText("Fresh", { selector: "h3" })).toBeTruthy();
  });

  it("shows the error state with Retry, and Retry calls the API again", async () => {
    mocks.again.mockReset();
    mocks.again.mockResolvedValueOnce({ ok: false, code: "explain_timeout" });
    await open(message);
    fireEvent.click(screen.getByRole("button", { name: "Explain again" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Try again.");
    mocks.again.mockReturnValueOnce(new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(mocks.again).toHaveBeenCalledTimes(2));
  });

  it("budget_exceeded shows its own message and no Retry", async () => {
    mocks.again.mockReset();
    mocks.again.mockResolvedValueOnce({ ok: false, code: "budget_exceeded" });
    await open(message);
    fireEvent.click(screen.getByRole("button", { name: "Explain again" }));
    expect((await screen.findByRole("alert")).textContent).toContain("token limit");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});

describe("Explain from selection (7.9b)", () => {
  const selectText = (text: string) => {
    const paragraph = document.querySelectorAll(".chat-prose p")[1]!;
    const node = paragraph.firstChild!;
    const start = (node.textContent ?? "").indexOf(text);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + text.length);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent.mouseUp(paragraph);
  };

  it("Explain in the selection toolbar creates a note, stores it and opens its popover", async () => {
    mocks.upsert.mockClear();
    mocks.create.mockReset();
    mocks.create.mockResolvedValueOnce({ ok: true, note: { ...note, id: "s1", origin: "selection", quote: "jarak dibagi waktu", title: "Division", versions: [version("Division", "Because rate.")], body: "Because rate." } });
    render(<Harness messages={[message]} />);
    selectText("jarak dibagi waktu");
    fireEvent.click(await screen.findByRole("button", { name: "Explain" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith("m1", "jarak dibagi waktu"));
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledWith("m1", expect.objectContaining({ id: "s1" })));
  });

  it("shows an error with Retry when the request fails, and Retry sends it again", async () => {
    mocks.create.mockReset();
    mocks.create.mockResolvedValueOnce({ ok: false, code: "explain_model_failed" });
    render(<Harness messages={[message]} />);
    selectText("jarak dibagi waktu");
    fireEvent.click(await screen.findByRole("button", { name: "Explain" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Try again.");
    mocks.create.mockReturnValueOnce(new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Explaining\u2026")).toBeTruthy();
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });

  it("Explain is disabled with the reason once the answer has 20 notes", async () => {
    mocks.create.mockReset();
    const many = Array.from({ length: 20 }, (_, i) => ({ ...note, id: `x${i}`, blockIndex: 0, anchorQuote: "pengantar singkat tentang gerak", origin: "selection" as const }));
    render(<Harness messages={[{ ...message, explainNotes: many } as ChatMessage]} />);
    selectText("jarak dibagi waktu");
    const button = await screen.findByRole("button", { name: "Explain" });
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("status").textContent).toContain("Limit reached: 20 notes per answer");
    fireEvent.click(button);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

describe("parseExplainNotes (7.9b)", () => {
  it("reads old notes as one auto version, keeps selection notes sharing a block, and clamps current", () => {
    const base = { block_index: 0, anchor_quote: "intro text here", kind: "reason", title: "T", body: "B" };
    const parsed = parseExplainNotes([
      { id: "a", ...base },
      { id: "b", ...base, origin: "selection", quote: "intro text", versions: [{ kind: "context", title: "V1", body: "b1", created_at: "2026-11-12T00:00:00Z" }, { kind: "context", title: "V2", body: "b2" }], current: 9 },
      { id: "c", ...base },
    ]);
    expect(parsed.map((n) => n.id)).toEqual(["a", "b"]);
    expect(parsed[0]).toMatchObject({ origin: "auto", current: 0, versions: [{ title: "T", body: "B" }] });
    expect(parsed[1]).toMatchObject({ origin: "selection", quote: "intro text", current: 1, title: "V2", kind: "context" });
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
