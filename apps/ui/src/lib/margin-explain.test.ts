// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { fitMarginCard, MARGIN_MIN_WIDTH, marginCardsAllowed, readMarginExplain, stackMarginCards, visibleChatCount, writeMarginExplain } from "@/lib/margin-explain";

const ok = { enabled: true, railOpen: false, previewOpen: false, areaWidth: MARGIN_MIN_WIDTH, chatCount: 1 };

describe("marginCardsAllowed (30.8b)", () => {
  it("shows cards only when every condition holds", () => {
    expect(marginCardsAllowed(ok)).toBe(true);
    expect(marginCardsAllowed({ ...ok, enabled: false })).toBe(false);
    expect(marginCardsAllowed({ ...ok, railOpen: true })).toBe(false);
    expect(marginCardsAllowed({ ...ok, previewOpen: true })).toBe(false);
    expect(marginCardsAllowed({ ...ok, areaWidth: MARGIN_MIN_WIDTH - 1 })).toBe(false);
  });

  it("falls back when more than one chat is visible; one chat shows the card", () => {
    expect(marginCardsAllowed({ ...ok, chatCount: 2 })).toBe(false);
    expect(marginCardsAllowed({ ...ok, chatCount: 1 })).toBe(true);
    expect(visibleChatCount()).toBe(1); // belum ada split/multi-pane (Fase 33)
  });

  it("covers the 1488, 1600 and 1712 widths", () => {
    for (const areaWidth of [1488, 1600, 1712]) expect(marginCardsAllowed({ ...ok, areaWidth })).toBe(true);
  });
});

describe("stackMarginCards", () => {
  it("keeps a lone card straight and pushes close cards down without overlap", () => {
    expect(stackMarginCards([{ y: 100, height: 90 }])).toEqual([{ top: 80, elbow: 0 }]);
    const placed = stackMarginCards([
      { y: 100, height: 90 },
      { y: 110, height: 70 },
      { y: 400, height: 60 },
    ]);
    expect(placed[1]!.top).toBe(placed[0]!.top + 90 + 8);
    expect(placed[1]!.elbow).toBeGreaterThan(0);
    expect(placed[2]).toEqual({ top: 380, elbow: 0 });
  });
});

describe("margin preference", () => {
  it("defaults to On and persists Off", () => {
    window.localStorage.removeItem("works.marginExplain");
    expect(readMarginExplain()).toBe(true);
    writeMarginExplain(false);
    expect(readMarginExplain()).toBe(false);
    writeMarginExplain(true);
    expect(readMarginExplain()).toBe(true);
  });
});

describe("fitMarginCard", () => {
  it("shifts left first, then narrows, so the card ends left of the message rail", () => {
    expect(fitMarginCard(400)).toEqual({ gap: 32, width: 248 });
    expect(fitMarginCard(280)).toEqual({ gap: 32, width: 248 });
    expect(fitMarginCard(270)).toEqual({ gap: 22, width: 248 });
    expect(fitMarginCard(255)).toEqual({ gap: 16, width: 239 });
  });
});
