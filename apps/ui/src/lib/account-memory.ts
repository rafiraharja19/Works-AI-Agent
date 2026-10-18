import { toast } from "sonner";
import { CHAT_API_BASE, getAuthHeaders } from "@/lib/chat-sse";

/** Memory preferensi akun (Phase 9). Semua akses lewat backend; token Supabase pengguna dipakai sebagai otorisasi. */
const MEMORY_ENDPOINT = `${CHAT_API_BASE}/api/memory/preferences`;

export type AccountPreference = {
  key: string;
  label: string;
  value: string | null;
  version: number;
  updated_at?: string | null;
  source_conversation_id?: string | null;
};

export type AllowedPreferenceKey = {
  key: string;
  label: string;
  /** Daftar nilai bila key bertipe pilihan; null bila teks terbatas (mis. kode mata uang). */
  values: string[] | null;
};

export type AccountPreferencesResponse = {
  enabled: boolean;
  preferences: AccountPreference[];
  allowed_keys: AllowedPreferenceKey[];
};

export type PreferenceSavedFrame = {
  type: "preference_saved";
  key: string;
  label: string;
  value: string;
  previous_value: string | null;
  version: number;
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = await getAuthHeaders();
  const response = await fetch(`${MEMORY_ENDPOINT}${path}`, {
    ...init,
    headers: { ...headers, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (!response.ok) {
    let detail = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      // body bukan JSON: pakai status HTTP
    }
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

export function listPreferences(): Promise<AccountPreferencesResponse> {
  return request<AccountPreferencesResponse>("");
}

export function updatePreference(key: string, value: string) {
  return request<{ key: string; value: string; version: number }>(`/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: JSON.stringify({ value }),
  });
}

export function deletePreference(key: string) {
  return request<{ deleted: boolean; key: string }>(`/${encodeURIComponent(key)}`, { method: "DELETE" });
}

export function undoPreference(key: string, expectedVersion: number, previousValue: string | null) {
  return request<{ key: string; value: string | null; removed: boolean }>(
    `/${encodeURIComponent(key)}/undo`,
    {
      method: "POST",
      body: JSON.stringify({ expected_version: expectedVersion, previous_value: previousValue }),
    },
  );
}

export type PreferenceToastLabels = {
  saved: string;
  undo: string;
  undone: string;
  undoFailed: string;
};

/**
 * Notifikasi non-blocking "Preferensi disimpan" dengan tombol Undo (Phase 9). Undo mengembalikan nilai sebelumnya
 * atau menghapus baris baru; backend menolaknya bila preferensi sudah berubah sejak disimpan otomatis.
 */
export function notifyPreferenceSaved(frame: PreferenceSavedFrame, labels: PreferenceToastLabels) {
  toast(labels.saved, {
    description: `${frame.label}: ${frame.value}`,
    duration: 10000,
    action: {
      label: labels.undo,
      onClick: () => {
        undoPreference(frame.key, frame.version, frame.previous_value)
          .then(() => toast(labels.undone))
          .catch(() => toast.error(labels.undoFailed));
      },
    },
  });
}
