import { describe, expect, it } from "vitest";
import { canNavBack, canNavForward, planNav } from "./nav";

const none = { canGoBack: false, canGoForward: false };

describe("riwayat tab browser dengan halaman awal", () => {
  it("back dari entri pertama (dibuka dari halaman awal) kembali ke halaman awal", () => {
    const home = { homeOrigin: true, atHome: false };
    expect(planNav("back", home, none)).toBe("show-home");
    expect(canNavBack(home, none)).toBe(true);
  });
  it("back memakai riwayat web selama masih ada entri sebelumnya", () => {
    expect(planNav("back", { homeOrigin: true, atHome: false }, { canGoBack: true, canGoForward: false })).toBe("history-back");
  });
  it("forward dari halaman awal menampilkan situs lagi; back di halaman awal tidak berbuat apa-apa", () => {
    const home = { homeOrigin: true, atHome: true };
    expect(planNav("forward", home, none)).toBe("leave-home");
    expect(canNavForward(home, none)).toBe(true);
    expect(planNav("back", home, { canGoBack: true, canGoForward: false })).toBe("none");
  });
  it("tab yang tidak berasal dari halaman awal tidak punya entri halaman awal", () => {
    const home = { homeOrigin: false, atHome: false };
    expect(planNav("back", home, none)).toBe("none");
    expect(canNavBack(home, none)).toBe(false);
  });
  it("forward memakai riwayat web bila ada", () => {
    expect(planNav("forward", { homeOrigin: true, atHome: false }, { canGoBack: true, canGoForward: true })).toBe("history-forward");
    expect(planNav("forward", { homeOrigin: true, atHome: false }, none)).toBe("none");
  });
});
