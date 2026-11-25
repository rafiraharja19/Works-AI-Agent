import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { providersApi, type LocalRuntime, type LocalStartStatus } from "@/lib/settings-api";

const LABEL: Record<string, string> = { ollama: "Start Ollama", lmstudio: "Start LM Studio server" };

/** Teks tampil dibuat klien dari `status` (K6); `started` dan `already_running` tidak butuh teks karena pemanggil mengulang. */
function messageFor(status: LocalStartStatus, name: string): string | null {
  if (status === "timeout") return `${name} did not answer within 20 seconds. Start it yourself, then try again.`;
  if (status === "failed") return `Works could not start ${name}. Start it yourself, then try again.`;
  if (status === "not_installed") return `${name} is not installed in its usual place.`;
  return null;
}

/**
 * Tombol "Start Ollama" / "Start LM Studio server" (25.2): ada hanya bila programnya terpasang dan servernya mati.
 * `presetId` mengunci satu program (sheet Add provider); tanpa itu (kartu galat chat) dipilih program yang punya provider aktif.
 * `start()` mengembalikan true bila server menjawab, supaya pemanggil mengulang probe atau giliran.
 */
export function useStartableRuntime({ enabled, presetId }: { enabled: boolean; presetId?: string }) {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["local-runtime-status"], queryFn: providersApi.localStatus, enabled, staleTime: 0, gcTime: 0, retry: false });
  const providers = useQuery({ queryKey: ["providers"], queryFn: providersApi.list, enabled: enabled && !presetId, retry: false });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const configured = new Set((providers.data ?? []).filter((provider) => provider.enabled).map((provider) => provider.id));
  const runtime: LocalRuntime | undefined = (status.data ?? []).find(
    (item) => item.installed && !item.running && (presetId ? item.preset_id === presetId : configured.has(item.preset_id)),
  );

  async function start(): Promise<boolean> {
    if (!runtime || busy) return false;
    setBusy(true);
    setMessage(null);
    try {
      const result = await providersApi.localStart(runtime.preset_id);
      const text = messageFor(result.status, runtime.name);
      setMessage(text);
      if (!text) await queryClient.invalidateQueries({ queryKey: ["local-runtime-status"] });
      return !text;
    } catch {
      setMessage(`Works could not start ${runtime.name}. Start it yourself, then try again.`);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { runtime, label: runtime ? (LABEL[runtime.preset_id] ?? `Start ${runtime.name}`) : "", busy, message, start };
}
