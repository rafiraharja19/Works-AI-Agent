// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  window.sessionStorage.clear();
  vi.resetModules();
});
afterEach(() => vi.restoreAllMocks());

describe("pending-model memakai sessionStorage (N14b-51)", () => {
  it("pilihan bertahan setelah modul dimuat ulang dan dihapus setelah dipakai", async () => {
    const first = await import("@/lib/pending-model");
    first.setPendingModel("claude-x");
    vi.resetModules();
    const reloaded = await import("@/lib/pending-model");
    expect(reloaded.peekPendingModel()).toBe("claude-x");
    expect(reloaded.takePendingModel()).toBe("claude-x");
    expect(window.sessionStorage.getItem("works.pending-model")).toBeNull();
    vi.resetModules();
    expect((await import("@/lib/pending-model")).peekPendingModel()).toBeNull();
  });

  it("storage yang melempar galat tidak merusak store", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const mod = await import("@/lib/pending-model");
    expect(mod.peekPendingModel()).toBeNull();
    mod.setPendingModel("m");
    expect(mod.peekPendingModel()).toBe("m");
  });
});
