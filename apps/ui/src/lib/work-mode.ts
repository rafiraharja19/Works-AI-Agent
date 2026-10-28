import { apiJson } from "@/lib/api";

/** Mode pengerjaan (Fase 18): Manual (bawaan), Plan (hanya meneliti dan merencanakan), Auto (jalan sendiri dalam batas). */
export type WorkMode = "manual" | "plan" | "auto";
export const WORK_MODES: WorkMode[] = ["manual", "plan", "auto"];

export const isWorkMode = (value: unknown): value is WorkMode => typeof value === "string" && (WORK_MODES as string[]).includes(value);

/** `/plan`, `/manual`, `/auto` di composer. `/planx` bukan perintah. */
export function parseModeCommand(text: string): { mode: WorkMode } | null {
  const match = /^\/(plan|manual|auto)\s*$/i.exec(text.trim());
  return match ? { mode: match[1]!.toLowerCase() as WorkMode } : null;
}

export type ConversationMode = { mode: WorkMode; last_mode: WorkMode; modes: WorkMode[] };

const conversationPath = (conversationId: string) => `/api/conversations/${encodeURIComponent(conversationId)}/mode`;

export const workModeApi = {
  get: (conversationId: string) => apiJson<ConversationMode>(conversationPath(conversationId)),
  set: (conversationId: string, mode: WorkMode) => apiJson<{ mode: WorkMode }>(conversationPath(conversationId), { method: "PUT", json: { mode } }),
  lastMode: () => apiJson<{ last_mode: WorkMode; modes: WorkMode[] }>("/api/work-mode/settings"),
  setLastMode: (mode: WorkMode) => apiJson<{ last_mode: WorkMode }>("/api/work-mode/settings", { method: "PUT", json: { mode } }),
};

const WARNED_KEY = "works.auto-mode-warned";

/** Peringatan Auto ditampilkan sekali per pemasangan (dicatat di localStorage; tanpa localStorage = selalu tampil). */
export function autoWarningSeen(): boolean {
  try {
    return window.localStorage.getItem(WARNED_KEY) === "1";
  } catch {
    return false;
  }
}

export function markAutoWarningSeen(): void {
  try {
    window.localStorage.setItem(WARNED_KEY, "1");
  } catch {
    /* tanpa penyimpanan: peringatan muncul lagi, aman */
  }
}
