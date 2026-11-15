// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OpeningChatSkeleton, RecentsSkeleton } from "@/components/chat-skeletons";
import { pickNotice } from "@/lib/chat-notice";

afterEach(cleanup);

describe("L6.2: skeleton, banner offline vs Reconnecting", () => {
  it("skeleton riwayat: lima bilah di dalam satu status", () => {
    const { container } = render(<RecentsSkeleton />);
    expect(screen.getByRole("status", { name: "Loading conversations" })).toBeTruthy();
    expect(container.querySelectorAll("[data-skeleton]")).toHaveLength(5);
  });

  it("skeleton membuka percakapan: gelembung + dua blok teks, tanpa spinner kedua", () => {
    const { container } = render(<OpeningChatSkeleton />);
    expect(screen.getByRole("status", { name: "Loading conversation" })).toBeTruthy();
    expect(container.querySelectorAll("[data-skeleton]")).toHaveLength(8);
    expect(container.querySelector(".animate-spin")).toBeNull();
  });

  it("banner offline dan Reconnecting tidak pernah bersamaan", () => {
    const flags = [true, false];
    for (const offline of flags)
      for (const reconnecting of flags)
        for (const turnActive of flags) {
          const kind = pickNotice({ offline, reconnecting, turnActive, contextRatio: null });
          expect(["offline", "reconnecting", null]).toContain(kind);
        }
    // Giliran putus: hanya Reconnecting. Di luar giliran: hanya offline.
    expect(pickNotice({ offline: true, reconnecting: true, turnActive: true, contextRatio: null })).toBe("reconnecting");
    expect(pickNotice({ offline: true, reconnecting: false, turnActive: true, contextRatio: null })).toBeNull();
    expect(pickNotice({ offline: true, reconnecting: false, turnActive: false, contextRatio: null })).toBe("offline");
  });
});
