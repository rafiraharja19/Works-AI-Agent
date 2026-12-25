// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hasUiZoom, setUiZoom, zoomPercent } from "./ui-zoom";

const stubDesktop = () => {
  const setZoom = vi.fn(async (level: number) => level);
  Object.assign(window, { works: { desktop: { setZoom } } });
  return setZoom;
};

afterEach(() => {
  window.localStorage.clear();
  Reflect.deleteProperty(window, "works");
});

describe("ui-zoom", () => {
  it("maps levels to Electron zoom percent", () => {
    expect([-3, -0.5, 0, 0.5, 5].map(zoomPercent)).toEqual([58, 91, 100, 110, 249]);
  });

  it("clamps to the bounds and does nothing without the desktop bridge", () => {
    expect(hasUiZoom()).toBe(false);
    setUiZoom(1);
    const setZoom = stubDesktop();
    setUiZoom(9);
    setUiZoom(-9);
    expect(setZoom.mock.calls).toEqual([[5], [-3]]);
  });

  it("theme-init.js migrates the old interface text size once", () => {
    const code = readFileSync(new NodeURL("../../public/theme-init.js", import.meta.url), "utf8");
    for (const [stored, expected] of [["small", -0.5], ["large", 0.5], ["default", null]] as const) {
      const setZoom = stubDesktop();
      window.localStorage.setItem("works.uiSize", stored);
      new Function(code)();
      expect(setZoom.mock.calls).toEqual(expected === null ? [] : [[expected]]);
      expect(window.localStorage.getItem("works.uiSize")).toBeNull();
    }
  });
});
