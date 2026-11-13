import { afterEach, describe, expect, it, vi } from "vitest";
import { getViewportMode } from "./chat";

function setWidth(w: number) {
  vi.stubGlobal("window", {
    matchMedia: (q: string) => ({ matches: w >= Number(/min-width: (\d+)px/.exec(q)![1]) }),
  });
}
afterEach(() => vi.unstubAllGlobals());

// Sidebar 280 px: wide mulai 1560, medium mulai 1048.
describe("getViewportMode dengan sidebar 280 px", () => {
  it("1488 px → medium (area chat 1208 < 1280)", () => {
    setWidth(1488);
    expect(getViewportMode()).toBe("medium");
  });
  it("1712 px → wide (area chat 1432)", () => {
    setWidth(1712);
    expect(getViewportMode()).toBe("wide");
  });
});
