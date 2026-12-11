// @vitest-environment jsdom
import { useRef } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatExplainMarkers } from "@/components/chat-explain-markers";
import type { ChatMessage } from "@/lib/chat/types";
import type { ExplainNote } from "@/lib/explain-notes";

const mocks = vi.hoisted(() => ({ pin: vi.fn(), upsert: vi.fn(), del: vi.fn(async () => true), again: vi.fn(), create: vi.fn() }));
vi.mock("@/lib/explain-notes-api", () => ({ deleteExplainNote: mocks.del, createExplainNote: mocks.create, againExplainNote: mocks.again, pinExplainNote: mocks.pin }));
vi.mock("@/lib/chat-store", () => ({ removeExplainNote: vi.fn(), upsertExplainNote: mocks.upsert }));

beforeAll(() => {
  const rect = { left: 20, top: 200, right: 120, bottom: 220, width: 100, height: 20, x: 20, y: 200, toJSON: () => ({}) };
  Range.prototype.getBoundingClientRect = () => rect;
  Range.prototype.getClientRects = (() => [rect]) as unknown as Range["getClientRects"];
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 100 });
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const version = { kind: "reason" as const, title: "Why divide by time", body: "Speed is **distance per time**.", createdAt: null };
const makeNote = (over: Partial<ExplainNote> = {}): ExplainNote => ({
  id: "n1",
  blockIndex: 1,
  anchorQuote: "kecepatan adalah jarak dibagi waktu tempuh",
  kind: "reason",
  title: version.title,
  body: version.body,
  origin: "auto",
  versions: [version],
  current: 0,
  ...over,
});
const msg = (...notes: ExplainNote[]) => ({ id: "m1", role: "bot", content: "x", streaming: false, explainNotes: notes }) as unknown as ChatMessage;

function Harness({ messages, margin }: { messages: ChatMessage[]; margin: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div data-scroller>
      <div ref={ref} data-chat-column>
        <div id="msg-m1">
          <div className="chat-prose">
            <p>Pengantar singkat tentang gerak.</p>
            <p>Kecepatan adalah jarak dibagi waktu tempuh. Massa tidak ikut.</p>
          </div>
        </div>
      </div>
      <ChatExplainMarkers messages={messages} contentRef={ref} margin={margin} />
    </div>
  );
}

describe("Margin Explain cards (30.8b)", () => {
  it("margin on: shows the card (icon + English kind, Copy then Pin, title, body) and no marker; off: marker and no card", async () => {
    const { rerender, container } = render(<Harness messages={[msg(makeNote())]} margin />);
    const card = await screen.findByRole("note", { name: "Why: Why divide by time" });
    const buttons = Array.from(card.querySelectorAll("header button")).map((b) => b.getAttribute("aria-label"));
    expect(buttons).toEqual(["Copy note", "Pin note"]);
    expect(card.querySelector("h3")?.textContent).toBe("Why divide by time");
    expect(card.textContent).toContain("distance per time");
    expect(container.querySelector("[data-explain-marker]")).toBeNull();
    expect(container.querySelector("[data-explain-guide]")).not.toBeNull();
    rerender(<Harness messages={[msg(makeNote())]} margin={false} />);
    await waitFor(() => expect(container.querySelector("[data-explain-marker]")).not.toBeNull());
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("Copy writes title and body, swaps to the check icon with a Copied tooltip, then reverts", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<Harness messages={[msg(makeNote())]} margin />);
    const copy = await screen.findByRole("button", { name: "Copy note" });
    expect(copy.querySelector("svg.lucide-copy")).not.toBeNull();
    fireEvent.click(copy);
    await waitFor(() => expect(copy.querySelector("svg.lucide-check")).not.toBeNull());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect((writeText.mock.calls as unknown as string[][])[0]![0]).toContain("Why divide by time");
    expect((await screen.findAllByText("Copied")).length).toBeGreaterThan(0);
    await waitFor(() => expect(copy.querySelector("svg.lucide-copy")).not.toBeNull(), { timeout: 3000 });
  });

  it("Pin calls PATCH once with the toggled flag and stores the returned note; pinned shows a filled icon", async () => {
    mocks.pin.mockResolvedValueOnce({ ok: true, note: makeNote({ pinned: true }) });
    const { rerender } = render(<Harness messages={[msg(makeNote())]} margin />);
    fireEvent.click(await screen.findByRole("button", { name: "Pin note" }));
    await waitFor(() => expect(mocks.upsert).toHaveBeenCalledWith("m1", expect.objectContaining({ pinned: true })));
    expect(mocks.pin).toHaveBeenCalledTimes(1);
    expect(mocks.pin).toHaveBeenCalledWith("m1", "n1", true);
    rerender(<Harness messages={[msg(makeNote({ pinned: true }))]} margin />);
    const unpin = await screen.findByRole("button", { name: "Unpin note" });
    expect(unpin.getAttribute("aria-pressed")).toBe("true");
    expect(unpin.querySelector("svg.fill-current")).not.toBeNull();
  });

  it("a failed Pin keeps the card state and shows an alert", async () => {
    mocks.pin.mockResolvedValueOnce({ ok: false, code: "explain_note_not_found" });
    render(<Harness messages={[msg(makeNote())]} margin />);
    fireEvent.click(await screen.findByRole("button", { name: "Pin note" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn’t update this note");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("fallback keeps a pinned note's marker visible, an unpinned one hidden until focus", async () => {
    const { container, rerender } = render(<Harness messages={[msg(makeNote())]} margin={false} />);
    await waitFor(() => expect(container.querySelector("[data-explain-marker]")).not.toBeNull());
    expect(container.querySelector("[data-explain-marker]")!.className).toContain("sr-only");
    rerender(<Harness messages={[msg(makeNote({ pinned: true }))]} margin={false} />);
    await waitFor(() => expect(container.querySelector("[data-explain-marker]")!.className).not.toContain("sr-only"));
  });

  it("stacks two nearby notes without overlap and makes no extra fetch-like calls on re-render", async () => {
    const second = makeNote({ id: "n2", blockIndex: 1, title: "Second", versions: [{ ...version, title: "Second" }] });
    const { container, rerender } = render(<Harness messages={[msg(makeNote(), second)]} margin />);
    await waitFor(() => expect(container.querySelectorAll("[data-explain-margin-card]")).toHaveLength(2));
    const tops = () => Array.from(container.ownerDocument.querySelectorAll<HTMLElement>("[data-explain-margin-card]")).map((card) => parseFloat(card.parentElement!.style.top));
    await waitFor(() => expect(tops().every(Number.isFinite)).toBe(true));
    const [a, b] = tops().sort((x, y) => x - y);
    expect(b! - a!).toBeGreaterThanOrEqual(108);
    act(() => window.dispatchEvent(new Event("resize")));
    rerender(<Harness messages={[msg(makeNote(), second)]} margin />);
    expect(mocks.pin).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.again).not.toHaveBeenCalled();
  });
});
