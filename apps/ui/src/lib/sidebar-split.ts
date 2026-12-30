import type { CSSProperties } from "react";
import { TEAM_SIZE_DEFAULT, type TeamSize } from "@/lib/team-size";

/** 38.2y: batas bawah = judul + satu Team + satu Bot, dan judul + dua chat. */
export const TEAMS_MIN = 128;
export const RECENTS_MIN = 128;

/** 38.2t: baris pilihan pengguna bisa lebih tinggi; 44 = judul + jarak (128 − Team 45 − Bot 39). */
export function teamsMin(size: Partial<TeamSize> | undefined, row: number | undefined): number {
  const v = { ...TEAM_SIZE_DEFAULT, ...size };
  const botH = size?.botH ?? (row ? row + 6 : v.botH);
  return Math.max(TEAMS_MIN, Math.max(v.teamH, v.teamA + 5) + Math.max(botH, v.botA + 5) + 44);
}

/** Jendela terlalu pendek untuk kedua batas: batas mengalah, masing-masing paling banyak separuh. */
export function clampTeams(teams: number, total: number, min = TEAMS_MIN): number {
  return Math.min(total - Math.min(RECENTS_MIN, total / 2), Math.max(Math.min(min, total / 2), teams));
}

/** Perbandingan lewat flex-grow berbasis 0, jadi ikut tinggi jendela tanpa JavaScript. */
export function splitStyle(share: number, min: number): CSSProperties {
  return { flex: `${share} 1 0px`, minHeight: `min(${min}px, 50%)` };
}
