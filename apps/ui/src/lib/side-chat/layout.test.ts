// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { clampFloat, clampPanelSize, DEFAULT_LAYOUT, fitsSplit, getSideChatLayout, resizeFloat, __resetSideChatLayout } from "./layout";

describe("tata letak side chat (14b.10c)", () => {
  it("ukuran panel dibatasi minimum panel dan menyisakan minimum main chat", () => {
    expect(clampPanelSize("right", 100, 1000)).toBe(280);
    expect(clampPanelSize("right", 900, 1000)).toBe(640); // 1000 - 360 main
    expect(clampPanelSize("bottom", 50, 800)).toBe(200);
    expect(clampPanelSize("bottom", 700, 800)).toBe(500); // 800 - 300 main
  });

  it("panel hanya berdampingan bila kedua minimum terpenuhi; selain itu menjadi overlay", () => {
    expect(fitsSplit("right", 380, 1000)).toBe(true);
    expect(fitsSplit("right", 380, 600)).toBe(false); // < 280 + 360
    expect(fitsSplit("right", 700, 1000)).toBe(false); // main < 360
    expect(fitsSplit("top", 320, 700)).toBe(true);
    expect(fitsSplit("top", 320, 450)).toBe(false);
  });

  it("jendela mengambang selalu di dalam area dan tidak di bawah minimum", () => {
    const bounds = { width: 900, height: 700 };
    expect(clampFloat({ x: -40, y: -10, width: 420, height: 480 }, bounds)).toEqual({ x: 0, y: 0, width: 420, height: 480 });
    expect(clampFloat({ x: 800, y: 600, width: 420, height: 480 }, bounds)).toEqual({ x: 480, y: 220, width: 420, height: 480 });
    expect(clampFloat({ x: 0, y: 0, width: 50, height: 50 }, bounds)).toMatchObject({ width: 320, height: 280 });
    expect(clampFloat({ x: 0, y: 0, width: 2000, height: 2000 }, bounds)).toMatchObject({ width: 900, height: 700 });
  });

  it("ubah ukuran dari sisi barat menggeser x dan berhenti di minimum", () => {
    const bounds = { width: 900, height: 700 };
    const start = { x: 200, y: 100, width: 400, height: 400 };
    expect(resizeFloat(start, "w", -50, 0, bounds)).toEqual({ x: 150, y: 100, width: 450, height: 400 });
    expect(resizeFloat(start, "w", 500, 0, bounds)).toMatchObject({ width: 320, x: 280 });
    expect(resizeFloat(start, "se", 30, 40, bounds)).toEqual({ x: 200, y: 100, width: 430, height: 440 });
    expect(resizeFloat(start, "n", 0, -60, bounds)).toEqual({ x: 200, y: 40, width: 400, height: 460 });
  });

  it("bawaan: kanan 380 px, tanpa Fill", () => {
    expect(DEFAULT_LAYOUT).toMatchObject({ position: "right", width: 380, fill: false });
  });

  it("peristiwa storage dari jendela lain memperbarui pilihan", () => {
    __resetSideChatLayout();
    const value = JSON.stringify({ ...DEFAULT_LAYOUT, position: "left", fill: true });
    window.dispatchEvent(new StorageEvent("storage", { key: "works.sideChat.layout", newValue: value }));
    expect(getSideChatLayout()).toMatchObject({ position: "left", fill: true });
    window.dispatchEvent(new StorageEvent("storage", { key: "works.sideChat.layout", newValue: null }));
    expect(getSideChatLayout()).toMatchObject({ position: "right", fill: false });
    __resetSideChatLayout();
  });
});
