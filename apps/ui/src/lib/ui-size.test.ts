// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { URL as NodeURL } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { UI_SIZE_STORAGE_KEY, applyUiSize, getUiSize, setUiSize } from "./ui-size";

const attr = () => document.documentElement.getAttribute("data-ui-size");

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-ui-size");
});

describe("ui-size", () => {
  it("nilai tak dikenal atau kosong → default", () => {
    expect(getUiSize()).toBe("default");
    window.localStorage.setItem(UI_SIZE_STORAGE_KEY, "huge");
    expect(getUiSize()).toBe("default");
  });
  it("small/large dipasang sebagai atribut, default menghapusnya", () => {
    setUiSize("small");
    expect(attr()).toBe("small");
    expect(getUiSize()).toBe("small");
    setUiSize("large");
    expect(attr()).toBe("large");
    setUiSize("default");
    expect(attr()).toBeNull();
  });
  it("applyUiSize memakai nilai tersimpan", () => {
    window.localStorage.setItem(UI_SIZE_STORAGE_KEY, "large");
    applyUiSize();
    expect(attr()).toBe("large");
  });
  it("theme-init.js setara: memasang atribut yang sama dan mengabaikan nilai tak dikenal", () => {
    const code = readFileSync(new NodeURL("../../public/theme-init.js", import.meta.url), "utf8");
    for (const [stored, expected] of [["small", "small"], ["large", "large"], ["default", null], ["huge", null]] as const) {
      document.documentElement.removeAttribute("data-ui-size");
      window.localStorage.setItem(UI_SIZE_STORAGE_KEY, stored);
      new Function(code)();
      expect(attr()).toBe(expected);
    }
  });
});
