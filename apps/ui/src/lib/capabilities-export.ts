import { apiJson } from "@/lib/api";
import { localSink } from "@/lib/files/sinks/local";

/** Bagian ekspor kemampuan (20.3): hanya rute GET yang sudah ada; tidak satu pun mengembalikan nilai rahasia (env hanya nama + "terisi/belum"). */
export const CAPABILITY_SECTIONS = {
  skills: "/api/skills",
  mcp_servers: "/api/mcp/servers",
  plugins: "/api/plugins",
  tools: "/api/tools-catalog",
  catalog: "/api/catalog",
  subagent_profiles: "/api/subagents/profiles",
  subagent_tools: "/api/subagents/tools",
  subagent_settings: "/api/subagents/settings",
} as const;

export type CapabilitySection = keyof typeof CAPABILITY_SECTIONS;

export type CapabilitiesExport = {
  format: "works-capabilities";
  version: 1;
  exported_at: string;
  sections: Partial<Record<CapabilitySection, unknown>>;
  errors: Partial<Record<CapabilitySection, string>>;
};

/** Kumpulkan semua bagian; bagian yang gagal dicatat di `errors` alih-alih menggagalkan seluruh ekspor. */
export async function buildCapabilitiesExport(now: Date = new Date()): Promise<CapabilitiesExport> {
  const result: CapabilitiesExport = { format: "works-capabilities", version: 1, exported_at: now.toISOString(), sections: {}, errors: {} };
  const entries = Object.entries(CAPABILITY_SECTIONS) as [CapabilitySection, string][];
  await Promise.all(
    entries.map(async ([section, path]) => {
      try {
        result.sections[section] = await apiJson<unknown>(path);
      } catch (error) {
        result.errors[section] = error instanceof Error ? error.message : String(error);
      }
    }),
  );
  return result;
}

export function capabilitiesFileName(now: Date = new Date()): string {
  return `works-capabilities-${now.toISOString().slice(0, 10)}.json`;
}

/** Simpan ekspor sebagai berkas JSON lewat unduhan biasa (Electron menampilkan dialog simpan). */
export async function saveCapabilitiesExport(now: Date = new Date()): Promise<CapabilitiesExport> {
  const data = await buildCapabilitiesExport(now);
  await localSink.save(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }), capabilitiesFileName(now));
  return data;
}
