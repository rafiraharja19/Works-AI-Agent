import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiJson, isRemoteBrowser } from "@/lib/api";
import { useChatMode } from "@/lib/full-access";
import { getConversationModel } from "@/lib/model-command";
import { MODE_LABEL, type WorkMode } from "@/lib/work-mode";

export type SettingChange = { kind: "mode" | "model"; value: string | null; at: string };

const label = ({ kind, value }: SettingChange) =>
  kind === "mode" ? `Mode changed to ${MODE_LABEL[value as WorkMode] ?? value}` : `Model changed to ${value ?? "Auto"}`;

/** Baris transkrip per id pesan (tampil sesudahnya): nilai akhir tiap jenis yang berbeda dari nilai saat pesan itu (38.2c). */
export function settingLines(messages: Array<{ id: string; createdAt: number }>, changes: SettingChange[]): Map<string, string> {
  const lines = new Map<string, string>();
  messages.forEach((message, index) => {
    const until = messages[index + 1]?.createdAt ?? Infinity;
    const parts = (["mode", "model"] as const).flatMap((kind) => {
      const own = changes.filter((change) => change.kind === kind);
      const before = own.filter((change) => Date.parse(change.at) <= message.createdAt).at(-1);
      const after = own.filter((change) => Date.parse(change.at) <= until).at(-1);
      return before && after && before.value !== after.value ? [label(after)] : [];
    });
    if (parts.length) lines.set(message.id, parts.join(" · "));
  });
  return lines;
}

/** `null` = incognito atau chat baru. Web remote tidak punya rutenya. */
export function useSettingLines(conversationId: string | null, messages: Array<{ id: string; createdAt: number }>): Map<string, string> {
  const enabled = Boolean(conversationId) && !isRemoteBrowser();
  // Mode dan model ikut kunci: pemilih dan perintah memperbarui kedua kueri itu sesudah PUT berhasil, jadi baris ikut dimuat ulang.
  const { mode } = useChatMode(conversationId, { enabled });
  const model = useQuery({ queryKey: ["conversation-model", conversationId], queryFn: () => getConversationModel(conversationId!), enabled, retry: false }).data?.model;
  const { data } = useQuery({
    queryKey: ["setting-changes", conversationId, mode, model ?? null, messages.length],
    queryFn: () => apiJson<{ changes?: SettingChange[] }>(`/api/conversations/${conversationId}/setting-changes`),
    enabled,
    retry: false,
    placeholderData: (previous, query) => (query?.queryKey[1] === conversationId ? keepPreviousData(previous) : undefined),
  });
  return settingLines(messages, data?.changes ?? []);
}
