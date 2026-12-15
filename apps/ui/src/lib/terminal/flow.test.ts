import { describe, expect, it, vi } from "vitest";
import { createFlowControl } from "./flow";
import { terminalKeyAction } from "./keys";

describe("flow control", () => {
  it("jeda di HIGH, lanjut di LOW setelah xterm selesai menulis", () => {
    const set = vi.fn();
    const flow = createFlowControl(set, 100, 20);
    const done = [flow.track(60), flow.track(60)];
    expect(set).toHaveBeenCalledExactlyOnceWith(true);
    done[0]!();
    expect(flow.paused).toBe(true);
    done[1]!();
    expect(set).toHaveBeenLastCalledWith(false);
    expect(flow.pending).toBe(0);
  });
  it("tidak menjeda keluaran kecil", () => {
    const set = vi.fn();
    createFlowControl(set, 100, 20).track(10)();
    expect(set).not.toHaveBeenCalled();
  });
});

describe("aturan tombol terminal", () => {
  const key = (k: string, o: Partial<KeyboardEvent> = {}) => ({ key: k, ctrlKey: true, shiftKey: false, altKey: false, metaKey: false, ...o });
  it("salin/tempel", () => {
    expect(terminalKeyAction(key("C", { shiftKey: true }))).toBe("copy");
    expect(terminalKeyAction(key("V", { shiftKey: true }))).toBe("paste");
  });
  it("pintasan aplikasi tidak masuk shell", () => {
    for (const k of ["Tab", "w", "\\", ";", "/"]) expect(terminalKeyAction(key(k))).toBe("app");
    expect(terminalKeyAction(key("A", { shiftKey: true }))).toBe("app");
  });
  it("sisanya ke shell (Ctrl+C, Ctrl+B, huruf biasa)", () => {
    expect(terminalKeyAction(key("c"))).toBe("shell");
    expect(terminalKeyAction(key("b"))).toBe("shell");
    expect(terminalKeyAction(key("a", { ctrlKey: false }))).toBe("shell");
  });
});
