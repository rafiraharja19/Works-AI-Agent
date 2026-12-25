// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { memo, useRef } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatMessage } from "@/lib/chat/types";
import { ChatMessageRail } from "./chat-message-rail";

let listRenders = 0;
const List = memo(function List({ messages }: { messages: ChatMessage[] }) {
  listRenders += 1;
  return messages.map((message) => <div key={message.id} id={`msg-${message.id}`} />);
});

function Harness({ messages }: { messages: ChatMessage[] }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  return (
    <div>
      <div ref={scrollRef} data-testid="scroller">
        <List messages={messages} />
      </div>
      <textarea aria-label="composer" />
      <ChatMessageRail messages={messages} scrollRef={scrollRef} />
    </div>
  );
}

const chat = (count: number): ChatMessage[] =>
  Array.from({ length: count }, (_, i) => [
    { id: `u${i + 1}`, role: "user" as const, text: `question ${i + 1}`, createdAt: Date.now() - 125 * 60_000 },
    { id: `b${i + 1}`, role: "bot" as const, text: `answer ${i + 1}`, createdAt: Date.now() },
  ]).flat();

const rail = () => screen.getByRole("toolbar", { name: "Your messages" });
const ticks = () => within(rail()).getAllByRole("button", { name: /^Message \d+ of/ });
const tick = (n: number) => within(rail()).getByRole("button", { name: new RegExp(`^Message ${n} of`) });
const preview = () => document.querySelector<HTMLElement>("[data-rail-preview]");
const current = () => preview()!.querySelector<HTMLElement>("[data-current]")!;
const hover = (n: number) => fireEvent.mouseMove(tick(n));
const openSearch = () => {
  hover(3);
  fireEvent.click(screen.getByRole("button", { name: "Filter your messages" }));
  return screen.getByRole("combobox", { name: "Filter your messages" });
};
const frames = async () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
beforeEach(() => {
  listRenders = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("lines", () => {
  it("draws nothing without a typed message", () => {
    render(<Harness messages={[{ id: "b", role: "bot", text: "hi", createdAt: 0 }]} />);
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("draws one line per message, at most 20, with the last one current and one tab stop", () => {
    render(<Harness messages={chat(25)} />);
    expect(ticks()).toHaveLength(20);
    expect(tick(25).getAttribute("aria-current")).toBe("true");
    expect(ticks().filter((node) => node.tabIndex === 0)).toEqual([tick(25)]);
  });

  it("is hidden when the chat area is narrower than 512 px", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(500);
    render(<Harness messages={chat(3)} />);
    expect(screen.queryByRole("toolbar")).toBeNull();
  });
});

describe("preview", () => {
  it("shows three messages before and after, the answer, and both counts", () => {
    render(<Harness messages={chat(10)} />);
    hover(5);
    const text = preview()!.textContent!;
    expect(current().textContent).toContain("question 5");
    expect(current().textContent).toContain("answer 5");
    for (const n of [2, 3, 4, 6, 7, 8]) expect(text).toContain(`question ${n}`);
    expect(text).not.toContain("question 9");
    expect(rail().querySelector("[data-before]")!.textContent).toBe("4");
    expect(rail().querySelector("[data-after]")!.textContent).toBe("5");
  });

  it("shows the age after dwelling on the selected message", async () => {
    render(<Harness messages={chat(3)} />);
    hover(2);
    act(() => current().focus());
    expect((await screen.findByRole("tooltip")).textContent).toBe("2h 5m ago");
  });

  it("labels an image-only message", () => {
    render(<Harness messages={[{ id: "u", role: "user", text: "", createdAt: 0 }]} />);
    hover(1);
    expect(current().textContent).toContain("Image attachment");
  });

  it("closes when the pointer leaves", () => {
    render(<Harness messages={chat(3)} />);
    hover(2);
    fireEvent.mouseLeave(rail().closest("[data-message-rail]")!);
    expect(preview()).toBeNull();
  });

  it("moves one message per wheel notch, and by accumulated trackpad deltas", () => {
    render(<Harness messages={chat(10)} />);
    hover(5);
    fireEvent.wheel(rail(), { deltaY: 100 });
    expect(current().textContent).toContain("question 6");
    fireEvent.wheel(rail(), { deltaY: -30 });
    expect(current().textContent).toContain("question 6");
    fireEvent.wheel(rail(), { deltaY: -30 });
    expect(current().textContent).toContain("question 5");
  });

  it("takes arrow keys from the composer, unless a menu already used them", () => {
    render(<Harness messages={chat(10)} />);
    hover(5);
    const composer = screen.getByLabelText("composer");
    fireEvent.keyDown(composer, { key: "ArrowUp" });
    expect(current().textContent).toContain("question 4");
    const used = new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true });
    used.preventDefault();
    act(() => void composer.dispatchEvent(used));
    expect(current().textContent).toContain("question 4");
  });

  it("opens on keyboard focus and moves focus with Home after Escape", () => {
    render(<Harness messages={chat(10)} />);
    act(() => tick(10).focus());
    expect(current().textContent).toContain("question 10");
    fireEvent.keyDown(tick(10), { key: "Escape" });
    expect(preview()).toBeNull();
    fireEvent.keyDown(tick(10), { key: "Home" });
    expect(document.activeElement).toBe(tick(1));
    expect(current().textContent).toContain("question 1");
    fireEvent.keyDown(tick(1), { key: "ArrowDown" });
    expect(current().textContent).toContain("question 2");
  });
});

describe("search", () => {
  it("filters, marks the match, numbers it, and Escape clears then closes", () => {
    render(<Harness messages={chat(12)} />);
    const input = openSearch();
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: "QUESTION 1" } });
    expect(screen.getByRole("status").getAttribute("aria-label")).toBe("4 of 12");
    expect(screen.getAllByRole("option")).toHaveLength(4);
    expect(current().querySelector("mark")!.textContent).toBe("question 1");
    // Search starts from the current (last) message.
    expect(current().textContent).toContain("12/12");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(current().textContent).toContain("11/12");
    fireEvent.click(screen.getByRole("button", { name: "Previous match" }));
    expect(current().textContent).toContain("10/12");
    fireEvent.change(input, { target: { value: "nothing" } });
    expect(preview()!.textContent).toContain("No messages match");
    fireEvent.keyDown(input, { key: "Escape" });
    expect((input as HTMLInputElement).value).toBe("");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(document.activeElement).toBe(tick(12));
    expect(preview()).toBeNull();
  });

  it("jumps to the filtered message whose line was clicked", () => {
    render(<Harness messages={chat(12)} />);
    fireEvent.change(openSearch(), { target: { value: "question 1" } });
    fireEvent.pointerDown(tick(10));
    fireEvent.click(tick(10));
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(tick(10).getAttribute("aria-current")).toBe("true");
  });

  it("opens with Alt+ArrowDown and closes on an outside click", () => {
    render(<Harness messages={chat(4)} />);
    act(() => tick(2).focus());
    fireEvent.keyDown(tick(2), { key: "ArrowDown", altKey: true });
    expect(screen.getByRole("combobox")).toBeTruthy();
    fireEvent.pointerDown(screen.getByLabelText("composer"));
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});

describe("jumping", () => {
  it("scrolls the message to the top and realigns while remounted messages change height", async () => {
    vi.useFakeTimers();
    render(<Harness messages={chat(5)} />);
    const scroller = screen.getByTestId("scroller");
    let offset = 900;
    scroller.scrollTop = 1000;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const top = this.id === "msg-u2" ? offset - scroller.scrollTop : 0;
      return { top, bottom: top, left: 0, right: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => ({}) };
    });
    fireEvent.click(tick(2));
    expect(scroller.scrollTop).toBe(888);
    offset = 960;
    await frames();
    expect(scroller.scrollTop).toBe(948);
    expect(document.getElementById("msg-u2")!.classList.contains("msg-highlight")).toBe(true);
    expect(tick(2).getAttribute("aria-current")).toBe("true");
  });

  it("jumps with Enter from the search panel", () => {
    render(<Harness messages={chat(5)} />);
    const input = openSearch();
    fireEvent.change(input, { target: { value: "question 4" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(tick(4).getAttribute("aria-current")).toBe("true");
  });
});

describe("scrolling", () => {
  it("updates the current line 120 ms after scrolling stops without re-rendering the list", async () => {
    vi.useFakeTimers();
    render(<Harness messages={chat(5)} />);
    const scroller = screen.getByTestId("scroller");
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const top = ({ "msg-u1": -400, "msg-u2": -100, "msg-u3": 10 } as Record<string, number>)[this.id] ?? 500;
      return { top: this === scroller ? 0 : top, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
    });
    vi.spyOn(scroller, "scrollHeight", "get").mockReturnValue(2000);
    const before = listRenders;
    fireEvent.scroll(scroller);
    await act(async () => void (await vi.advanceTimersByTimeAsync(119)));
    expect(tick(5).getAttribute("aria-current")).toBe("true");
    await act(async () => void (await vi.advanceTimersByTimeAsync(1)));
    expect(tick(3).getAttribute("aria-current")).toBe("true");
    hover(2);
    fireEvent.wheel(rail(), { deltaY: 100 });
    expect(listRenders).toBe(before);
  });

  it("marks the message on screen at mount and after messages load, without any scroll", async () => {
    vi.useFakeTimers();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const top = this.dataset.testid === "scroller" ? 0 : this.id === "msg-u1" ? 10 : 500;
      return { top, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) };
    });
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(2000);
    const view = render(<Harness messages={[]} />);
    view.rerender(<Harness messages={chat(5)} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(120)));
    expect(tick(1).getAttribute("aria-current")).toBe("true");
    view.unmount();
    render(<Harness messages={chat(5)} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(120)));
    expect(tick(1).getAttribute("aria-current")).toBe("true");
  });

  it("does not keep a clicked message current once the user scrolls on", async () => {
    vi.useFakeTimers();
    render(<Harness messages={chat(5)} />);
    const scroller = screen.getByTestId("scroller");
    fireEvent.click(tick(2));
    await frames();
    fireEvent.wheel(scroller, { deltaY: 100 });
    fireEvent.scroll(scroller);
    await frames();
    // At the bottom of an unscrollable jsdom area the last message is current.
    expect(tick(5).getAttribute("aria-current")).toBe("true");
  });
});
