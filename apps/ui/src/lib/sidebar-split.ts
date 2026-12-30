import type { CSSProperties } from "react";

/** 38.2y: batas bawah = judul + satu Team + satu Bot, dan judul + dua chat. */
export const TEAMS_MIN = 128;
export const RECENTS_MIN = 128;

/** Jendela terlalu pendek untuk kedua batas: batas mengalah, masing-masing paling banyak separuh. */
export function clampTeams(teams: number, total: number): number {
  return Math.min(total - Math.min(RECENTS_MIN, total / 2), Math.max(Math.min(TEAMS_MIN, total / 2), teams));
}

/** Perbandingan lewat flex-grow berbasis 0, jadi ikut tinggi jendela tanpa JavaScript. */
export function splitStyle(share: number, min: number): CSSProperties {
  return { flex: `${share} 1 0px`, minHeight: `min(${min}px, 50%)` };
}
