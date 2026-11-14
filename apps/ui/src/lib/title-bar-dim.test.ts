// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { resetDimLayers, useDimLayer } from "./title-bar-dim";

describe("useDimLayer", () => {
  const setTitleBarDim = vi.fn(() => Promise.resolve());
  beforeEach(() => {
    resetDimLayers();
    setTitleBarDim.mockClear();
    (window as unknown as { works: unknown }).works = { desktop: { setTitleBarDim } };
  });
  afterEach(() => {
    delete (window as unknown as { works?: unknown }).works;
  });

  it("kirim IPC hanya saat berganti 0↔1 dengan lapisan bertumpuk", () => {
    const a = renderHook(() => useDimLayer());
    const b = renderHook(() => useDimLayer());
    expect(setTitleBarDim.mock.calls).toEqual([[true]]);
    a.unmount();
    expect(setTitleBarDim).toHaveBeenCalledTimes(1);
    b.unmount();
    expect(setTitleBarDim.mock.calls).toEqual([[true], [false]]);
  });

  it("active=false tidak memasang lapisan; tanpa jembatan Electron tidak galat", () => {
    renderHook(() => useDimLayer(false));
    expect(setTitleBarDim).not.toHaveBeenCalled();
    delete (window as unknown as { works?: unknown }).works;
    expect(() => renderHook(() => useDimLayer()).unmount()).not.toThrow();
  });
});
