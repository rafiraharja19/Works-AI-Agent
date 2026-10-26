import { apiJson } from "@/lib/api";

export type PluginCommand = { plugin: string; name: string; command: string; description: string; argument_hint: string };

const CALL = /^\/[a-z0-9][a-z0-9-]{0,14}:[a-z0-9][a-z0-9-]{0,31}(\s|$)/;

export const pluginCommandsApi = {
  list: async () => (await apiJson<{ commands: PluginCommand[] }>("/api/plugin-commands")).commands,
  /** Teks `/plugin:perintah argumen` -> prompt; null bila bukan command plugin terpasang (kirim apa adanya). Gagal jaringan = null. */
  expand: async (text: string): Promise<string | null> => {
    if (!CALL.test(text.trim())) return null;
    try {
      const result = await apiJson<{ expanded: boolean; prompt?: string }>("/api/plugin-commands/expand", { method: "POST", json: { text: text.trim() } });
      return result.expanded && result.prompt ? result.prompt : null;
    } catch {
      return null;
    }
  },
};
