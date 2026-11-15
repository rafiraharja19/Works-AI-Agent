import { apiJson } from "@/lib/api";
import type { PreferenceSavedFrame } from "@/lib/account-memory";

type SavedPreference = { key: string; label: string; value: string; version: number; message_id: string | null };
export type SessionState = { saved_preferences?: SavedPreference[] };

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
