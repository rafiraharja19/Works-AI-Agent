/**
 * Satu cara menulis waktu di UI (22U U-0, X-03, T-02): relatif di bawah 7 hari, sesudahnya "Nov 17" (tahun hanya bila bukan tahun ini),
 * jam tanpa detik, locale `en-US`. Tidak ada `toLocaleString()` tanpa locale di `apps/ui/src`.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

type When = string | number | Date | null | undefined;

export type FormatWhenOptions = {
  /** Tambahkan jam ("Nov 17, 3:05 PM") pada bentuk tanggal; untuk jadwal dan log yang perlu jam tepat. */
  time?: boolean;
  /** Patokan "sekarang"; bawaan `Date.now()`. */
  now?: number;
};

function toMs(value: When): number {
  if (value === null || value === undefined || value === "") return Number.NaN;
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

const CLOCK = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

/** Jam saja, tanpa detik ("3:05 PM"); string kosong bila waktunya tidak valid. */
export function formatClock(value: When): string {
  const ms = toMs(value);
  return Number.isFinite(ms) ? CLOCK.format(ms) : "";
}

/** Waktu untuk dibaca orang; string kosong bila tidak valid. Masa depan memakai "in 3 h" dengan batas yang sama. */
export function formatWhen(value: When, options: FormatWhenOptions = {}): string {
  const ms = toMs(value);
  if (!Number.isFinite(ms)) return "";
  const now = options.now ?? Date.now();
  const diff = now - ms;
  const abs = Math.abs(diff);
  if (abs < WEEK) {
    const past = diff >= 0;
    if (abs < MINUTE) return "just now";
    const wrap = (text: string) => (past ? `${text} ago` : `in ${text}`);
    if (abs < HOUR) return wrap(`${Math.round(abs / MINUTE)} min`);
    if (abs < DAY) return wrap(`${Math.round(abs / HOUR)} h`);
    const days = Math.round(abs / DAY);
    if (days === 1) return past ? "yesterday" : "tomorrow";
    return wrap(`${days} days`);
  }
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  const date = new Date(ms).toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
  return options.time ? `${date}, ${CLOCK.format(ms)}` : date;
}
