// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatMessageViewport } from "@/components/chat-message-viewport";

let io: { cb: (entries: { isIntersecting: boolean }[]) => void; options: IntersectionObserverInit } | null = null;
let ro: ((entries: unknown[]) => void) | null = null;

beforeEach(() => {
  io = null;
  ro = null;
  vi.stubGlobal("IntersectionObserver", class { constructor(cb: never, options: IntersectionObserverInit) { io = { cb, options }; } observe() {} disconnect() {} });
  vi.stubGlobal("ResizeObserver", class { constructor(cb: never) { ro = cb; } observe() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const measure = (height: number) => act(() => ro?.([{ borderBoxSize: [{ blockSize: height }], contentRect: { height } }]));
const setNear = (isIntersecting: boolean) => act(() => io?.cb([{ isIntersecting }]));

describe("L7.3: ChatMessageViewport", () => {
  it("tanpa virtualize isi tidak pernah dilepas", () => {
    const { container } = render(<ChatMessageViewport messageId="a"><p>isi</p></ChatMessageViewport>);
    measure(120);
    expect(io).toBeNull();
    expect(container.textContent).toBe("isi");
  });

  it("virtualize: isi dilepas setelah terukur dan di luar area; penampung setinggi ukur dengan id msg-*; dipasang lagi saat mendekat", () => {
    const { container } = render(<ChatMessageViewport messageId="a" virtualize><p>isi</p></ChatMessageViewport>);
    expect(io).toBeNull(); // belum terukur: belum ada pengamat, isi tetap
    measure(120);
    expect(io?.options.rootMargin).toBe("1500px 0px");
    setNear(false);
    const ph = container.querySelector("[data-virtualized]") as HTMLElement;
    expect(ph.id).toBe("msg-a");
    expect(ph.style.height).toBe("120px");
    expect(container.textContent).toBe("");
    setNear(true);
    expect(container.querySelector("[data-virtualized]")).toBeNull();
    expect(container.textContent).toBe("isi");
  });

  it("pesan aktif (mengalir/terakhir) tidak pernah dilepas", () => {
    const { container } = render(<ChatMessageViewport messageId="a" virtualize active><p>isi</p></ChatMessageViewport>);
    measure(120);
    setNear(false);
    expect(container.textContent).toBe("isi");
  });

  it("membulatkan tinggi terukur dengan Math.round untuk mencegah pergeseran kumulatif", () => {
    const { container } = render(<ChatMessageViewport messageId="b" virtualize><p>isi</p></ChatMessageViewport>);
    measure(120.2);
    setNear(false);
    const ph = container.querySelector("[data-virtualized]") as HTMLElement;
    expect(ph.style.height).toBe("120px");

    setNear(true);
    measure(122.6);
    setNear(false);
    const ph2 = container.querySelector("[data-virtualized]") as HTMLElement;
    expect(ph2.style.height).toBe("123px");
  });
});
