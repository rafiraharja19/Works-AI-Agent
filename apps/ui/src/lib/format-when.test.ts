import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { formatClock, formatWhen } from "./format-when";

const NOW = new Date(2026, 10, 18, 15, 30).getTime(); // 18 Nov 2026 15:30 lokal
const ago = (ms: number) => NOW - ms;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("formatWhen", () => {
  it("relatif di bawah 7 hari", () => {
    expect(formatWhen(ago(20_000), { now: NOW })).toBe("just now");
    expect(formatWhen(ago(5 * MIN), { now: NOW })).toBe("5 min ago");
    expect(formatWhen(ago(3 * HOUR), { now: NOW })).toBe("3 h ago");
    expect(formatWhen(ago(DAY), { now: NOW })).toBe("yesterday");
    expect(formatWhen(ago(3 * DAY), { now: NOW })).toBe("3 days ago");
  });

  it("masa depan memakai 'in' dan 'tomorrow'", () => {
    expect(formatWhen(NOW + 2 * HOUR, { now: NOW })).toBe("in 2 h");
    expect(formatWhen(NOW + DAY, { now: NOW })).toBe("tomorrow");
  });

  it("7 hari atau lebih: 'Nov 17', tahun hanya bila bukan tahun ini, jam tanpa detik bila diminta", () => {
    expect(formatWhen(new Date(2026, 10, 3, 9, 5), { now: NOW })).toBe("Nov 3");
    expect(formatWhen(new Date(2025, 11, 24, 9, 5), { now: NOW })).toBe("Dec 24, 2025");
    expect(formatWhen(new Date(2026, 10, 3, 21, 5), { now: NOW, time: true })).toBe("Nov 3, 9:05 PM");
  });

  it("nilai tidak valid menjadi string kosong", () => {
    expect(formatWhen(null)).toBe("");
    expect(formatWhen(undefined)).toBe("");
    expect(formatWhen("bukan tanggal")).toBe("");
  });
});

describe("formatClock", () => {
  it("jam tanpa detik, en-US", () => {
    expect(formatClock(new Date(2026, 10, 18, 22, 0, 41))).toBe("10:00 PM");
    expect(formatClock("x")).toBe("");
  });
});

describe("tanpa toLocale*String() tanpa locale", () => {
  const SRC = join(import.meta.dirname, "..");
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? walk(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [join(dir, entry.name)] : [],
    );
  it("setiap toLocaleString/DateString/TimeString memakai locale", () => {
    const bad = walk(SRC).flatMap((file) =>
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .filter((line) => /toLocale(Date|Time)?String\((\)|\[)/.test(line) && !/^\s*(\*|\/\/)/.test(line))
        .map((line) => `${file.slice(SRC.length)}: ${line.trim().slice(0, 80)}`),
    );
    expect(bad).toEqual([]);
  });
});
