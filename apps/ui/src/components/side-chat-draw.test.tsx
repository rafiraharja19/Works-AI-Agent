// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { DrawOnScreenshot } from "./side-chat-draw";

beforeAll(() => {
  const ctx = new Proxy({}, { get: () => () => undefined });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
    cb(new Blob(["png"], { type: "image/png" }));
  };
  globalThis.Image = class {
    naturalWidth = 100;
    naturalHeight = 50;
    onload: (() => void) | null = null;
    set src(_: string) {
      queueMicrotask(() => this.onload?.());
    }
  } as never;
});
afterEach(cleanup);

const draw = () => screen.getByLabelText("Screenshot canvas") as HTMLCanvasElement;
const stroke = () => {
  fireEvent.pointerDown(draw(), { clientX: 1, clientY: 1, pointerId: 1 });
  fireEvent.pointerMove(draw(), { clientX: 9, clientY: 9, pointerId: 1 });
  fireEvent.pointerUp(draw(), { pointerId: 1 });
};

describe("DrawOnScreenshot (34.9)", () => {
  it("alat Pen/Arrow/Box menambah op, Undo menghapus, Send mengembalikan PNG", async () => {
    const onSend = vi.fn();
    render(<DrawOnScreenshot imageUrl="data:image/png;base64,AA" onSend={onSend} onCancel={vi.fn()} />);
    for (const tool of ["pen", "arrow", "box"]) {
      fireEvent.click(document.querySelector(`[data-draw-tool="${tool}"]`) as Element);
      stroke();
    }
    expect(draw().dataset.drawOps).toBe("3");
    fireEvent.click(document.querySelector("[data-draw-undo]") as Element);
    expect(draw().dataset.drawOps).toBe("2");
    await screen.findByText("Send to chat");
    fireEvent.click(document.querySelector("[data-draw-send]") as Element);
    await vi.waitFor(() => expect(onSend).toHaveBeenCalled());
    expect((onSend.mock.calls[0][0] as File).type).toBe("image/png");
  });
  it("Text: butuh isi; ditempatkan lewat klik", () => {
    render(<DrawOnScreenshot imageUrl="data:image/png;base64,AA" onSend={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(document.querySelector('[data-draw-tool="text"]') as Element);
    fireEvent.pointerDown(draw(), { clientX: 2, clientY: 2 });
    expect(draw().dataset.drawOps).toBe("0");
    fireEvent.change(document.querySelector("[data-draw-text]") as Element, { target: { value: "look" } });
    fireEvent.pointerDown(draw(), { clientX: 2, clientY: 2 });
    expect(draw().dataset.drawOps).toBe("1");
  });
  it("disabledReason menonaktifkan Send dan tampil sebagai petunjuk", async () => {
    render(<DrawOnScreenshot imageUrl="data:image/png;base64,AA" disabledReason="Open a side chat first" onSend={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText("Open a side chat first")).toBeTruthy();
    expect((document.querySelector("[data-draw-send]") as HTMLButtonElement).disabled).toBe(true);
  });
});
