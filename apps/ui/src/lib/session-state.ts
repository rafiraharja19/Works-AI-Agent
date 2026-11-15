import { apiJson } from "@/lib/api";
import type { PreferenceSavedFrame } from "@/lib/account-memory";
import type { BackgroundTask, GoalState, SubagentRun } from "@/lib/activity/run-state";

type SavedPreference = { key: string; label: string; value: string; version: number; message_id: string | null };
type StoredSubagent = { id: string; profile_name: string | null; status: string; instruction: string | null; tokens: number | null; message_id?: string | null };
type StoredBackground = { id: string; title: string; status: string; message_id?: string | null };
type StoredGoal = { phase: string; steps: number; max_steps: number; reason: string | null; message_id?: string | null };
export type SessionState = { saved_preferences?: SavedPreference[]; subagents?: StoredSubagent[]; background?: StoredBackground[]; goal?: StoredGoal | null };

/** Baris inline satu giliran: dipulihkan ke pesan bot yang menjawab pesan pengguna bertanda `message_id` (L5.2b). */
export type TurnRestore = { subagents?: SubagentRun[]; background?: BackgroundTask[]; goal?: GoalState };

export const fetchSessionState = (conversationId: string) => apiJson<SessionState>(`/api/conversations/${encodeURIComponent(conversationId)}/session-state`);

/**
 * Preferensi tersimpan per pesan bot (L5.2). Todos/goal/subagen/tugas latar dipulihkan kartu masing-masing dari endpointnya sendiri;
 * server tidak menautkannya ke pesan, jadi tidak ditempel ke baris pesan. `undoable: false`: `previous_value` tidak disimpan server.
 */
export function preferencesByMessage(state: SessionState): Map<string, PreferenceSavedFrame[]> {
  const byMessage = new Map<string, PreferenceSavedFrame[]>();
  for (const pref of state.saved_preferences ?? []) {
    if (!pref.message_id) continue;
    const frame: PreferenceSavedFrame = { type: "preference_saved", key: pref.key, label: pref.label, value: pref.value, previous_value: null, version: pref.version, undoable: false };
    byMessage.set(pref.message_id, [...(byMessage.get(pref.message_id) ?? []), frame]);
  }
  return byMessage;
}

/**
 * Subagen, tugas latar, dan goal per giliran, dikunci id pesan PENGGUNA (L5.2b; kolom `message_id` server). Baris lama tanpa
 * `message_id` tidak ditempel ke pesan mana pun (penempatannya akan dipalsukan); kartu rail tetap memuatnya dari endpoint sendiri.
 */
export function turnRestoreByUserMessage(state: SessionState): Map<string, TurnRestore> {
  const byUser = new Map<string, TurnRestore>();
  const slot = (id: string) => byUser.get(id) ?? byUser.set(id, {}).get(id)!;
  for (const run of state.subagents ?? []) {
    if (!run.message_id) continue;
    const entry = slot(run.message_id);
    entry.subagents = [...(entry.subagents ?? []), { runId: run.id, profile: run.profile_name || "subagent", status: run.status, tokens: typeof run.tokens === "number" ? run.tokens : null, ...(run.instruction?.trim() ? { task: run.instruction.trim().slice(0, 400) } : {}) }];
  }
  for (const task of state.background ?? []) {
    if (!task.message_id) continue;
    const entry = slot(task.message_id);
    entry.background = [...(entry.background ?? []), { id: task.id, title: task.title, status: task.status }];
  }
  const goal = state.goal;
  if (goal?.message_id) slot(goal.message_id).goal = { phase: goal.phase, step: goal.steps, maxSteps: goal.max_steps, reason: goal.reason ?? "" };
  return byUser;
}
