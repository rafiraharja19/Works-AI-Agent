/**
 * Margin Explain (30.8b): aturan tampil, pilihan per perangkat, dan aturan tumpuk kartu catatan di margin kanan. Murni (tanpa DOM
 * selain localStorage) agar bisa diuji langsung. Posisi kartu dihitung dari rect frasa saja (lihat `chat-explain-margin.tsx`).
 */
import { useSyncExternalStore } from "react";

/** Kolom 680 + 2 x (16 + 32 garis + 248 kartu); keputusan pemilik 7 (tetap, tanpa query kontainer). */
export const MARGIN_MIN_WIDTH = 1256;
export const MARGIN_CARD_WIDTH = 248;
export const MARGIN_GUIDE = 32;
export const MARGIN_CARD_GAP = 8;
/** Tinggi maksimum kartu; isi bergulir di dalam kartu (keputusan 8). */
export const MARGIN_CARD_MAX_HEIGHT = 260;
const HEADER_MID = 20; // pusat header kartu dari tepi atas (padding 6 + setengah header 28 = 20)

/**
 * Jumlah chat yang tampil di satu layar. Belum ada mekanisme split/multi-pane di kode (Fase 33, F5): selalu 1. Fase split
 * cukup menyambungkan fungsi ini; kartu margin hanya muncul bila hasilnya 1.
 */
export function visibleChatCount(): number {
  return 1;
}

export type MarginConditions = {
  enabled: boolean;
  railOpen: boolean;
  /** Side Chat atau SidePanel (pratinjau berkas) terbuka. */
  previewOpen: boolean;
  areaWidth: number;
  chatCount: number;
};

/** Kartu margin tampil hanya bila SEMUA syarat terpenuhi; selain itu fallback marker/popover. */
export function marginCardsAllowed(c: MarginConditions): boolean {
  return c.enabled && !c.railOpen && !c.previewOpen && c.chatCount <= 1 && c.areaWidth >= MARGIN_MIN_WIDTH;
}

/** Kolom penanda pesan (38.2h) memakai 28 px paling kanan panel. */
export const MARGIN_RAIL_CLEARANCE = 28;
const MARGIN_GUIDE_MIN = 16;

/** `room` = jarak tepi kanan kolom chat ke kolom penanda: kartu digeser ke kiri dulu (garis memendek), baru dipersempit. */
export function fitMarginCard(room: number): { gap: number; width: number } {
  const gap = Math.max(MARGIN_GUIDE_MIN, Math.min(MARGIN_GUIDE, room - MARGIN_CARD_WIDTH));
  return { gap, width: Math.min(MARGIN_CARD_WIDTH, room - gap) };
}

export type MarginItem = { y: number; height: number };
export type MarginPlacement = { top: number; elbow: number };

/**
 * Aturan tumpuk: urut menurut y frasa; `top = max(y - 20, bawahKartuSebelumnya + 8)` (hanya turun, tidak pernah naik).
 * `elbow` = selisih y pusat header terhadap y frasa (0 = garis lurus; lainnya = siku).
 */
export function stackMarginCards(items: MarginItem[]): MarginPlacement[] {
  const placed: MarginPlacement[] = [];
  let prevBottom = -Infinity;
  for (const item of items) {
    const top = Math.max(item.y - HEADER_MID, prevBottom + MARGIN_CARD_GAP);
    placed.push({ top, elbow: top + HEADER_MID - item.y });
    prevBottom = top + item.height;
  }
  return placed;
}

const KEY = "works.marginExplain";
const listeners = new Set<() => void>();

/** Default On; disimpan per perangkat (keputusan 11), bukan per percakapan. */
export function readMarginExplain(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function writeMarginExplain(value: boolean): void {
  try {
    window.localStorage.setItem(KEY, value ? "on" : "off");
  } catch {
    /* penyimpanan tidak tersedia: perubahan hanya berlaku sampai muat ulang */
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useMarginExplain(): boolean {
  return useSyncExternalStore(subscribe, readMarginExplain, () => true);
}
