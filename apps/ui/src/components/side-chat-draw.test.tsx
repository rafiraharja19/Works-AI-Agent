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

  describe("pin (34.9e)", () => {
    const pinAt = (x: number, y: number) => fireEvent.pointerDown(draw(), { clientX: x, clientY: y, pointerId: 1 });
    const sendOps = async (onSend: ReturnType<typeof vi.fn>) => {
      fireEvent.click(document.querySelector("[data-draw-send]") as Element);
      await vi.waitFor(() => expect(onSend).toHaveBeenCalled());
      return onSend.mock.calls.at(-1)?.[1] as { tool: string; at: { x: number; y: number }; text: string }[];
    };
    const setup = (onSend = vi.fn()) => {
      render(<DrawOnScreenshot variant="annotate" imageUrl="data:image/png;base64,AA" onSend={onSend} onCancel={vi.fn()} />);
      return onSend;
    };
    const notes = () => [...document.querySelectorAll<HTMLInputElement>("[data-draw-pin-note]")];

    it("annotate mulai dengan alat Pin, judul dan tombol Done; klik menaruh pin bernomor dengan kolom catatan", async () => {
      setup();
      expect(screen.getByText("Annotate image")).toBeTruthy();
      await screen.findByText("Done");
      expect(document.querySelector('[data-draw-tool="pin"]')?.getAttribute("aria-pressed")).toBe("true");
      pinAt(10, 10);
      pinAt(40, 20);
      expect(notes()).toHaveLength(2);
      expect(screen.getByText("2 of 10 pins")).toBeTruthy();
    });
    it("catatan bisa diedit, pin dipindah dengan seret, dihapus, dan semuanya bisa di-Undo", async () => {
      const onSend = setup();
      await screen.findByText("Done");
      pinAt(10, 10);
      fireEvent.change(notes()[0], { target: { value: "salah ketik" } });
      // seret pin 1 dari (10,10) ke (60,30)
      pinAt(10, 10);
      fireEvent.pointerMove(draw(), { clientX: 60, clientY: 30, pointerId: 1 });
      fireEvent.pointerUp(draw(), { pointerId: 1 });
      expect(await sendOps(onSend)).toEqual([{ tool: "pin", at: { x: 60, y: 30 }, text: "salah ketik" }]);
      const undo = () => fireEvent.click(document.querySelector("[data-draw-undo]") as Element);
      undo(); // batal pindah
      expect((await sendOps(onSend))[0].at).toEqual({ x: 10, y: 10 });
      fireEvent.click(document.querySelector("[data-draw-pin-delete]") as Element);
      expect(notes()).toHaveLength(0);
      undo(); // batal hapus
      expect(notes()[0].value).toBe("salah ketik");
      undo(); // batal edit catatan
      expect(notes()[0].value).toBe("");
      undo(); // batal menaruh pin
      expect(notes()).toHaveLength(0);
      expect((document.querySelector("[data-draw-undo]") as HTMLButtonElement).disabled).toBe(true);
    });
    it("batas 10 pin dan catatan 120 karakter", () => {
      setup();
      for (let i = 0; i < 12; i++) pinAt(10 + (i % 4) * 30, 10 + Math.floor(i / 4) * 30);
      expect(notes()).toHaveLength(10);
      expect(notes()[0].maxLength).toBe(120);
      fireEvent.change(notes()[0], { target: { value: "x".repeat(300) } });
      expect(notes()[0].value).toHaveLength(120);
    });
    it("Draw biasa tetap memakai Send to chat dan menyediakan alat Pin", () => {
      render(<DrawOnScreenshot imageUrl="data:image/png;base64,AA" onSend={vi.fn()} onCancel={vi.fn()} />);
      expect(screen.getByText("Draw on screenshot")).toBeTruthy();
      expect(document.querySelector('[data-draw-tool="pin"]')).toBeTruthy();
    });
  });
});
