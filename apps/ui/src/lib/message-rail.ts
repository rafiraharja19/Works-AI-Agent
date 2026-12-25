/**
 * 38.2h: the rules behind the user-message rail (docs/design/rencana-penanda-pesan.md §3),
 * kept free of React so they can be tested alone. Algorithms follow mockup-penanda-pesan.html.
 */
import type { ChatMessage } from "@/lib/chat/types";

export const RAIL_PITCH = 11;
const RAIL_MAX = 20;
const WAVE_HALF_ANGLE = 1.06;

export type RailMessage = { id: string; text: string; reply: string; createdAt: number };

const flatten = (value: string) => value.replace(/\s+/g, " ").trim();

// Steer rows are hidden by the pane; side cards and automated origins were not typed by the user.
// shortcut: Telegram/WhatsApp rows are stored origin "owner" and do count, tell them apart once the backend records a channel per message.
const isTyped = (message: ChatMessage) =>
  message.role === "user" &&
  !message.sideCard &&
  !message.stages?.includes("steer") &&
  (message.origin ?? "owner") === "owner";

export function railMessages(messages: ChatMessage[]): RailMessage[] {
  const rail: RailMessage[] = [];
  let open: RailMessage | undefined;
  for (const message of messages) {
    if (message.role === "bot") {
      if (open && !open.reply) open.reply = flatten(message.text.slice(0, 300));
    } else if (isTyped(message)) {
      open = { id: message.id, text: flatten(message.text), reply: "", createdAt: message.createdAt };
      rail.push(open);
    }
  }
  return rail;
}

/** As many lines as fit in 70% of the chat area, at most 20; an unmeasured area gets the maximum. */
export function lineCap(areaHeight: number): number {
  if (areaHeight <= 0) return RAIL_MAX;
  return Math.min(RAIL_MAX, Math.max(3, Math.floor((areaHeight * 0.7) / RAIL_PITCH)));
}

/** Even sampling that never drops the first, the last, or the ids in `keep`. */
export function sampleMessages<T extends { id: string }>(list: T[], cap: number, keep: (string | null)[]): T[] {
  if (list.length <= cap) return list;
  const last = list.length - 1;
  const picked = new Set<number>();
  for (let i = 0; i < cap; i += 1) picked.add(Math.round((i * last) / (cap - 1)));
  const pinned = new Set([0, last]);
  for (const id of keep) {
    const index = list.findIndex((item) => item.id === id);
    if (index >= 0) pinned.add(index);
  }
  for (const wanted of pinned) {
    if (picked.has(wanted)) continue;
    picked.add(wanted);
    let nearest: number | null = null;
    for (const index of picked) {
      if (!pinned.has(index) && (nearest === null || Math.abs(index - wanted) < Math.abs(nearest - wanted))) nearest = index;
    }
    if (nearest !== null) picked.delete(nearest);
  }
  return [...picked].sort((a, b) => a - b).map((index) => list[index]!);
}

/** `tops` are message offsets from the top of the visible chat area. */
export function activeIndex(tops: number[], atBottom: boolean): number {
  if (atBottom) return tops.length - 1;
  let active = 0;
  tops.forEach((top, index) => {
    if (top <= 20) active = index;
  });
  return active;
}

export function filterMessages<T extends { text: string }>(list: T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  return list.filter((item) => item.text.slice(0, 200).toLowerCase().includes(needle));
}

/** [before, match, after]; a match further than `lead` characters in is brought forward. */
export function snippet(text: string, query: string, lead: number): [string, string, string] {
  const needle = query.trim().toLowerCase();
  let at = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (at < 0) return [text, "", ""];
  let shown = text;
  if (at > lead) {
    const space = shown.indexOf(" ", at - lead);
    const cut = space >= 0 && space < at ? space + 1 : at;
    shown = `…${shown.slice(cut)}`;
    at -= cut - 1;
  }
  return [shown.slice(0, at), shown.slice(at, at + needle.length), shown.slice(at + needle.length)];
}

export const messageLabel = (message: { text: string }) => message.text || "Image attachment";

export function messageAge(createdAt: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - createdAt) / 60_000));
  const parts = [
    [Math.floor(minutes / 1440), "d"],
    [Math.floor(minutes / 60) % 24, "h"],
    [minutes % 60, "m"],
  ].filter(([value]) => value);
  if (!parts.length) return "just now";
  return `${parts.slice(0, 2).map(([value, unit]) => `${value}${unit}`).join(" ")} ago`;
}

/** Top of line `slot` of `count` when the hovered rail bends like a wheel. */
export function waveY(slot: number, count: number): number {
  const half = (count * RAIL_PITCH) / 2;
  return half * (1 + Math.sin(((slot * 2) / count - 1) * WAVE_HALF_ANGLE) / Math.sin(WAVE_HALF_ANGLE));
}

/** 1 in the middle of the wheel, smaller toward both ends. */
export const waveDepth = (slot: number, count: number) => Math.cos((((slot + 0.5) * 2) / count - 1) * WAVE_HALF_ANGLE);
