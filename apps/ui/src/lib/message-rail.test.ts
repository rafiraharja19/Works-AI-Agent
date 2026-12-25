import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/lib/chat/types";
import { mapRow } from "@/lib/chat/persistence";
import type { MessageRow } from "@/lib/conversations";
import {
  activeIndex,
  filterMessages,
  lineCap,
  messageAge,
  messageLabel,
  railMessages,
  sampleMessages,
  snippet,
  waveDepth,
  waveY,
} from "./message-rail";

const msg = (id: string, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  role: "user",
  text: `text ${id}`,
  createdAt: 0,
  ...over,
});
const list = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, text: `message ${i}` }));

describe("railMessages: only what the user typed", () => {
  it("excludes assistant rows, side chat cards, steer rows, and automated origins", () => {
    const rows = railMessages([
      msg("typed"),
      msg("bot", { role: "bot" }),
      msg("card", { sideCard: {} as ChatMessage["sideCard"] }),
      msg("steer", { stages: ["steer"] }),
      msg("hook", { origin: "channel_untrusted" }),
      msg("tool", { origin: "tool" }),
      msg("owner", { origin: "owner" }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["typed", "owner"]);
  });

  it("pairs each message with the first answer before the next user message", () => {
    const rows = railMessages([
      msg("u1", { text: "one\n\n  two" }),
      msg("b1", { role: "bot", text: "first\nanswer" }),
      msg("b2", { role: "bot", text: "second" }),
      msg("u2"),
    ]);
    expect(rows).toMatchObject([
      { id: "u1", text: "one two", reply: "first answer" },
      { id: "u2", reply: "" },
    ]);
  });

  it("receives origin from a stored row", () => {
    const row = { id: "r", role: "user", content: "x", created_at: "2026-12-24T00:00:00Z", origin: "channel_untrusted" };
    expect(railMessages([mapRow(row as MessageRow)])).toEqual([]);
  });
});

describe("sampleMessages", () => {
  it("keeps every message up to the cap", () => {
    for (const n of [1, 20]) expect(sampleMessages(list(n), 20, [])).toHaveLength(n);
  });

  it.each([21, 200])("samples %i messages evenly down to 20, keeping first, last and current", (n) => {
    const all = list(n);
    const current = all[Math.floor(n / 2) + 1].id;
    const ids = sampleMessages(all, 20, [current]).map((item) => item.id);
    expect(ids).toHaveLength(20);
    expect(ids).toContain(all[0].id);
    expect(ids).toContain(all[n - 1].id);
    expect(ids).toContain(current);
    expect(ids).toEqual(all.filter((item) => ids.includes(item.id)).map((item) => item.id));
  });

  it("caps the line count at 70% of the area height", () => {
    expect(lineCap(2000)).toBe(20);
    expect(lineCap(100)).toBe(6);
    expect(lineCap(10)).toBe(3);
    expect(lineCap(0)).toBe(20);
  });
});

describe("activeIndex", () => {
  it("is the last message at or above the top of the viewport", () => {
    expect(activeIndex([-500, -10, 20, 400], false)).toBe(2);
    expect(activeIndex([50, 400], false)).toBe(0);
  });

  it("is the last message at the bottom of the scroller", () => {
    expect(activeIndex([-500, 300, 600], true)).toBe(2);
  });
});

describe("search and labels", () => {
  it("filters on the first 200 characters, ignoring case", () => {
    const rows = [{ text: "Fix the Login page" }, { text: `${"a".repeat(200)} login` }];
    expect(filterMessages(rows, "  login ")).toEqual([rows[0]]);
    expect(filterMessages(rows, "")).toHaveLength(2);
  });

  it("cuts a late match at a word boundary and splits it out for marking", () => {
    expect(snippet("alpha beta gamma delta needle tail", "NEEDLE", 8)).toEqual(["…delta ", "needle", " tail"]);
    expect(snippet("needle first", "needle", 24)).toEqual(["", "needle", " first"]);
    expect(snippet("no match here", "zzz", 24)).toEqual(["no match here", "", ""]);
  });

  it("labels a message without text", () => {
    expect(messageLabel({ text: "" })).toBe("Image attachment");
    expect(messageLabel({ text: "hi" })).toBe("hi");
  });

  it("formats the age with two parts at most", () => {
    const now = 10 * 86_400_000;
    const ago = (minutes: number) => messageAge(now - minutes * 60_000, now);
    expect(ago(0)).toBe("just now");
    expect(ago(125)).toBe("2h 5m ago");
    expect(ago(1440 + 3)).toBe("1d 3m ago");
    expect(ago(2 * 1440 + 180 + 4)).toBe("2d 3h ago");
  });

  it("spreads lines like a wheel that spans the same height", () => {
    expect(waveY(0, 10)).toBeCloseTo(0);
    expect(waveY(10, 10)).toBeCloseTo(110);
    expect(waveY(6, 10) - waveY(5, 10)).toBeGreaterThan(waveY(1, 10) - waveY(0, 10));
    expect(waveDepth(5, 11)).toBeCloseTo(1);
    expect(waveDepth(0, 11)).toBeLessThan(0.6);
  });
});
