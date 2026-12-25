import { apiJson, isRemoteBrowser } from "@/lib/api";

/** Mode pengerjaan (Fase 18): Manual (bawaan), Plan (hanya meneliti dan merencanakan), Auto (jalan sendiri dalam batas). */
export type WorkMode = "manual" | "plan" | "auto" | "full_access";
export const WORK_MODES: WorkMode[] = ["manual", "plan", "auto", "full_access"];
export const MODE_LABEL: Record<WorkMode, string> = { manual: "Manual", plan: "Plan", auto: "Auto", full_access: "Full access" };
export const MODE_HINT: Record<WorkMode, string> = {
  manual: "Every risky action asks you first.",
  plan: "Works only researches and writes a plan. Nothing is changed until you approve it.",
  auto: "Works runs safe actions on its own. Anything risky still asks you.",
  full_access: "Never asks before acting. Shell commands can reach anything your Windows account can.",
};

export const isWorkMode = (value: unknown): value is WorkMode => typeof value === "string" && (WORK_MODES as string[]).includes(value);

/** `/plan`, `/manual`, `/auto` di composer. `/planx` bukan perintah. */
export function parseModeCommand(text: string): { mode: WorkMode } | null {
  const match = /^\/(plan|manual|auto)\s*$/i.exec(text.trim());
  return match ? { mode: match[1]!.toLowerCase() as WorkMode } : null;
}

export type ConversationMode = { mode: WorkMode; last_mode: WorkMode; modes: WorkMode[] };

const conversationPath = (conversationId: string) => `/api/conversations/${encodeURIComponent(conversationId)}/mode`;

export const workModeApi = {
  // Web Remote tidak boleh memanggil `…/mode` (remote_access.ALLOWED); baris percakapan boleh dibaca dan membawa `work_mode` (chat Bot: `effective_work_mode`).
  get: async (conversationId: string): Promise<{ mode: WorkMode }> => {
    if (!isRemoteBrowser()) return apiJson<ConversationMode>(conversationPath(conversationId));
    const { conversation } = await apiJson<{ conversation: { work_mode?: WorkMode; effective_work_mode?: WorkMode } }>(`/api/conversations/${encodeURIComponent(conversationId)}`);
    return { mode: conversation.effective_work_mode ?? conversation.work_mode ?? "manual" };
  },
  set: (conversationId: string, mode: WorkMode) => apiJson<{ mode: WorkMode }>(conversationPath(conversationId), { method: "PUT", json: { mode } }),
  lastMode: () => apiJson<{ last_mode: WorkMode; modes: WorkMode[] }>("/api/work-mode/settings"),
  setLastMode: (mode: WorkMode) => apiJson<{ last_mode: WorkMode }>("/api/work-mode/settings", { method: "PUT", json: { mode } }),
};

const WARNED_KEY = "works.auto-mode-warned";
const UI_SETTINGS = "/api/ui-settings";

const dropLocalKey = () => {
  try {
    window.localStorage.removeItem(WARNED_KEY);
  } catch {
    /* tanpa penyimpanan: tidak ada yang dihapus */
  }
};

const localKeySet = () => {
  try {
    return window.localStorage.getItem(WARNED_KEY) === "1";
  } catch {
    return false;
  }
};

const writeAck = () => apiJson<unknown>(UI_SETTINGS, { method: "PUT", json: { auto_mode_warning_ack: true } });

/** Peringatan Auto ditampilkan sekali; sumbernya `auto_mode_warning_ack` di UI settings. Server tak terjangkau = false (peringatan tetap tampil). Kunci localStorage lama dipindah sekali lalu dihapus. */
export async function autoWarningSeen(): Promise<boolean> {
  try {
    const { auto_mode_warning_ack } = await apiJson<{ auto_mode_warning_ack?: boolean }>(UI_SETTINGS);
    if (auto_mode_warning_ack) {
      dropLocalKey();
      return true;
    }
    if (!localKeySet()) return false;
    await writeAck();
    dropLocalKey();
    return true;
  } catch {
    return false;
  }
}

export async function markAutoWarningSeen(): Promise<void> {
  try {
    await writeAck();
    dropLocalKey();
  } catch {
    /* server tak terjangkau: peringatan muncul lagi, aman */
  }
}
