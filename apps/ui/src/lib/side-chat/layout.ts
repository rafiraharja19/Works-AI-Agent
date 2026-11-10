/**
 * Tata letak panel Side Chat (14b.10c-3/4): posisi, ukuran, Fill, dan jendela mengambang. Logika murni + penyimpanan per aplikasi
 * (bukan per percakapan) di `localStorage`; semua akses dibungkus try/catch karena bisa kosong atau melempar.
 */

import { useSyncExternalStore } from "react";

export type SideChatPosition = "left" | "right" | "top" | "bottom" | "float";
export type FloatRect = { x: number; y: number; width: number; height: number };

export type SideChatLayout = {
  position: SideChatPosition;
  /** Fill: panel menutupi seluruh area chat (main chat tetap terpasang tetapi inert). */
  fill: boolean;
  /** Lebar panel kiri/kanan (px). */
  width: number;
  /** Tinggi panel atas/bawah (px). */
  height: number;
  float: FloatRect;
};

export const DEFAULT_LAYOUT: SideChatLayout = {
  position: "right",
  fill: false,
  width: 380,
  height: 320,
  float: { x: 48, y: 64, width: 420, height: 480 },
};

/** Lebar tombol Expand (mockup 5.8). */
export const EXPANDED_WIDTH = 640;
export const MIN_PANEL_WIDTH = 280;
export const MIN_PANEL_HEIGHT = 200;
export const MIN_MAIN_WIDTH = 360;
export const MIN_MAIN_HEIGHT = 300;
export const MIN_FLOAT = { width: 320, height: 280 };

const KEY = "works.sideChat.layout";

export function isSide(position: SideChatPosition): position is "left" | "right" | "top" | "bottom" {
  return position !== "float";
}

export function isHorizontalSplit(position: SideChatPosition): boolean {
  return position === "left" || position === "right";
}

/** Ukuran panel dibatasi agar panel ≥ minimum dan main chat ≥ minimum di sumbu yang sama. */
export function clampPanelSize(position: "left" | "right" | "top" | "bottom", size: number, available: number): number {
  const [minPanel, minMain] = isHorizontalSplit(position) ? [MIN_PANEL_WIDTH, MIN_MAIN_WIDTH] : [MIN_PANEL_HEIGHT, MIN_MAIN_HEIGHT];
  const max = Math.max(minPanel, available - minMain);
  return Math.round(Math.min(Math.max(minPanel, size), max));
}

/** true bila ruang cukup untuk panel berdampingan dengan main chat; bila tidak, panel menjadi overlay penuh. */
export function fitsSplit(position: "left" | "right" | "top" | "bottom", size: number, available: number): boolean {
  const [minPanel, minMain] = isHorizontalSplit(position) ? [MIN_PANEL_WIDTH, MIN_MAIN_WIDTH] : [MIN_PANEL_HEIGHT, MIN_MAIN_HEIGHT];
  return available >= minPanel + minMain && size <= available - minMain;
}

/** Jendela mengambang selalu berada di dalam area dan tidak lebih kecil dari minimum. */
export function clampFloat(rect: FloatRect, bounds: { width: number; height: number }): FloatRect {
  const width = Math.round(Math.min(Math.max(MIN_FLOAT.width, rect.width), Math.max(MIN_FLOAT.width, bounds.width)));
  const height = Math.round(Math.min(Math.max(MIN_FLOAT.height, rect.height), Math.max(MIN_FLOAT.height, bounds.height)));
  return {
    width,
    height,
    x: Math.round(Math.min(Math.max(0, rect.x), Math.max(0, bounds.width - width))),
    y: Math.round(Math.min(Math.max(0, rect.y), Math.max(0, bounds.height - height))),
  };
}

type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** Ubah ukuran jendela mengambang dari satu sisi/sudut sebesar (dx, dy), lalu batasi. */
export function resizeFloat(rect: FloatRect, edge: Edge, dx: number, dy: number, bounds: { width: number; height: number }): FloatRect {
  let { x, y, width, height } = rect;
  if (edge.includes("e")) width += dx;
  if (edge.includes("s")) height += dy;
  if (edge.includes("w")) {
    const next = Math.max(MIN_FLOAT.width, width - dx);
    x += width - next;
    width = next;
  }
  if (edge.includes("n")) {
    const next = Math.max(MIN_FLOAT.height, height - dy);
    y += height - next;
    height = next;
  }
  return clampFloat({ x, y, width, height }, bounds);
}

function parse(raw: string | null): SideChatLayout {
  if (!raw) return DEFAULT_LAYOUT;
  try {
    const data = JSON.parse(raw) as Partial<SideChatLayout>;
    const position = (["left", "right", "top", "bottom", "float"] as const).includes(data.position as SideChatPosition) ? (data.position as SideChatPosition) : DEFAULT_LAYOUT.position;
    const num = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);
    const rect = (data.float ?? {}) as Partial<FloatRect>;
    return {
      position,
      fill: data.fill === true,
      width: num(data.width, DEFAULT_LAYOUT.width),
      height: num(data.height, DEFAULT_LAYOUT.height),
      float: {
        x: num(rect.x, DEFAULT_LAYOUT.float.x),
        y: num(rect.y, DEFAULT_LAYOUT.float.y),
        width: num(rect.width, DEFAULT_LAYOUT.float.width),
        height: num(rect.height, DEFAULT_LAYOUT.float.height),
      },
    };
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function load(): SideChatLayout {
  try {
    return parse(window.localStorage.getItem(KEY));
  } catch {
    return DEFAULT_LAYOUT;
  }
}

let current: SideChatLayout | null = null;
const listeners = new Set<() => void>();

export function getSideChatLayout(): SideChatLayout {
  current ??= load();
  return current;
}

export function setSideChatLayout(patch: Partial<SideChatLayout>): void {
  current = { ...getSideChatLayout(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* penyimpanan tak tersedia: pilihan hanya berlaku di sesi ini */
  }
  for (const listener of listeners) listener();
}

export function useSideChatLayout(): SideChatLayout {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSideChatLayout,
    () => DEFAULT_LAYOUT,
  );
}

// Jendela lain (atau sapuan UI) yang mengubah pilihan lewat localStorage memberi tahu lewat peristiwa `storage`.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== KEY) return;
    current = parse(event.newValue);
    for (const listener of listeners) listener();
  });
}

/** Hanya untuk tes: kembalikan ke bawaan dan lupakan cache. */
export function __resetSideChatLayout(): void {
  current = null;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* abaikan */
  }
  for (const listener of listeners) listener();
}
