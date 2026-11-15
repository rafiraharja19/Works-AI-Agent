// @vitest-environment jsdom
import * as React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReorderList } from "@/components/ui/reorder-list";

const undo = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notify", async (orig) => ({ ...(await orig<typeof import("@/lib/notify")>()), notify: { undo, error: vi.fn() } }));
afterEach(() => {
  cleanup();
  undo.mockClear();
});

type M = { id: string; name: string };
const MODELS: M[] = [
  { id: "a", name: "Alpha" },
  { id: "b", name: "Beta" },
  { id: "c", name: "Gamma" },
];

function setup() {
  const onReorder = vi.fn();
  render(<ReorderList items={MODELS} getId={(m) => m.id} getLabel={(m) => m.name} renderItem={(m) => m.name} onReorder={onReorder} label="Model order" />);
  const names = () => screen.getAllByRole("listitem").map((li) => li.textContent?.replace(/^\d+/, ""));
  const handle = (n: string) => screen.getByRole("button", { name: `Reorder ${n}` });
  return { onReorder, names, handle };
}
const live = () => screen.getByRole("status").textContent;

describe("ReorderList", () => {
  it("keyboard: pick up, move, drop saves once and offers Undo", () => {
    const { onReorder, names, handle } = setup();
    const h = handle("Alpha");
    fireEvent.keyDown(h, { key: " " });
    expect(h.getAttribute("aria-pressed")).toBe("true");
    expect(live()).toBe("Picked up Alpha, position 1 of 3. Use the arrow keys to move, Space to drop, Escape to cancel.");
    fireEvent.keyDown(h, { key: "ArrowDown" });
    expect(live()).toBe("Alpha moved to position 2 of 3.");
    fireEvent.keyDown(h, { key: "ArrowDown" });
    fireEvent.keyDown(h, { key: "ArrowDown" }); // batas bawah: tak bergerak
    expect(names()).toEqual(["Beta", "Gamma", "Alpha"]);
    expect(onReorder).not.toHaveBeenCalled();
    fireEvent.keyDown(h, { key: " " });
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(onReorder.mock.calls[0][0].map((m: M) => m.id)).toEqual(["b", "c", "a"]);
    expect(live()).toBe("Alpha dropped at position 3 of 3.");
    expect(undo).toHaveBeenCalledWith("Order updated", expect.objectContaining({ label: "Undo" }));
  });

  it("Escape cancels without saving", () => {
    const { onReorder, names, handle } = setup();
    const h = handle("Beta");
    fireEvent.keyDown(h, { key: " " });
    fireEvent.keyDown(h, { key: "ArrowUp" });
    expect(names()).toEqual(["Beta", "Alpha", "Gamma"]);
    fireEvent.keyDown(h, { key: "Escape" });
    expect(names()).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(live()).toBe("Reorder cancelled. Beta returned to position 2 of 3.");
    expect(onReorder).not.toHaveBeenCalled();
    expect(undo).not.toHaveBeenCalled();
  });

  it("dropping in place saves nothing; arrows ignored when not grabbed", () => {
    const { onReorder, handle } = setup();
    const h = handle("Alpha");
    fireEvent.keyDown(h, { key: "ArrowDown" });
    fireEvent.keyDown(h, { key: " " });
    fireEvent.keyDown(h, { key: " " });
    expect(onReorder).not.toHaveBeenCalled();
    expect(live()).toBe("Alpha dropped, position unchanged.");
  });

  it("Undo restores the previous order", () => {
    const { onReorder, handle } = setup();
    const h = handle("Alpha");
    fireEvent.keyDown(h, { key: " " });
    fireEvent.keyDown(h, { key: "ArrowDown" });
    fireEvent.keyDown(h, { key: " " });
    undo.mock.calls[0][1].onClick();
    expect(onReorder).toHaveBeenCalledTimes(2);
    expect(onReorder.mock.calls[1][0]).toBe(MODELS);
  });

  it("pointer drag moves the row under the pointer and drops on release", () => {
    const { onReorder, names, handle } = setup();
    const rows = screen.getAllByRole("listitem");
    rows.forEach((li, i) => (li.getBoundingClientRect = () => ({ top: i * 40, height: 40, bottom: i * 40 + 40 }) as DOMRect));
    const h = handle("Alpha");
    fireEvent.pointerDown(h, { button: 0, pointerId: 1 });
    fireEvent.pointerMove(h, { clientY: 100, pointerId: 1 });
    expect(names()).toEqual(["Beta", "Gamma", "Alpha"]);
    fireEvent.pointerUp(h, { pointerId: 1 });
    expect(onReorder.mock.calls[0][0].map((m: M) => m.id)).toEqual(["b", "c", "a"]);
  });
});
