import type { ProfileInput, SubagentProfile, SubagentTool } from "@/lib/settings-api";

/** Aturan yang sama dengan backend (`store/subagents.py`): id tanpa garis bawah, batas panjang dan angka. */
export const PROFILE_ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const MODEL_RE = /^[A-Za-z0-9._:/@-]{1,100}$/;
const ALLOWED_KEYS = new Set(["id", "name", "description", "instruction", "model", "tools", "skills", "max_seconds", "max_steps", "max_result_chars", "enabled"]);

/** `enabled` di berkas: true/false dipakai apa adanya; tanpa `enabled`, profil BARU masuk dalam keadaan mati dan profil yang ada tidak diubah sakelarnya. */
export type ImportedProfile = ProfileInput & { id: string };
export type ImportPlanItem = { profile: ImportedProfile; action: "create" | "update"; unknownTools: string[]; unknownSkills: string[] };
export type ParseResult = { profiles: ImportedProfile[]; errors: string[] };

function intIn(value: unknown, low: number, high: number, fallback: number): number | null {
  if (value === undefined) return fallback;
  return typeof value === "number" && Number.isInteger(value) && value >= low && value <= high ? value : null;
}

function names(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100 || !value.every((item) => typeof item === "string" && item.trim())) return null;
  return [...new Set(value.map((item: string) => item.trim()))];
}

/** Baca berkas profil: `{profiles: [...]}` (format draf) atau daftar profil langsung. Profil yang salah dilaporkan, sisanya tetap bisa diimpor. */
export function parseProfileFile(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { profiles: [], errors: ["The file is not valid JSON."] };
  }
  const list = Array.isArray(data) ? data : data && typeof data === "object" && Array.isArray((data as { profiles?: unknown }).profiles) ? (data as { profiles: unknown[] }).profiles : null;
  if (!list) return { profiles: [], errors: ["No profiles found. Expected a list of profiles or an object with a \"profiles\" list."] };
  const profiles: ImportedProfile[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  list.forEach((raw, index) => {
    const label = raw && typeof raw === "object" && typeof (raw as { id?: unknown }).id === "string" ? `"${(raw as { id: string }).id}"` : `#${index + 1}`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      errors.push(`Profile ${label}: not an object.`);
      return;
    }
    const item = raw as Record<string, unknown>;
    const extra = Object.keys(item).filter((key) => !ALLOWED_KEYS.has(key));
    const problems: string[] = [];
    if (extra.length) problems.push(`unknown fields ${extra.join(", ")}`);
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!PROFILE_ID_RE.test(id)) problems.push("id must be lowercase letters, digits and -, at most 32 characters");
    if (seen.has(id)) problems.push("id appears twice in the file");
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name || name.length > 80) problems.push("name is required (at most 80 characters)");
    const description = item.description === undefined ? "" : typeof item.description === "string" ? item.description.trim() : null;
    if (description === null || description.length > 300) problems.push("description must be text of at most 300 characters");
    const instruction = typeof item.instruction === "string" ? item.instruction.trim() : "";
    if (!instruction || instruction.length > 4000) problems.push("instruction is required (at most 4000 characters)");
    const model = item.model === undefined || item.model === null || item.model === "" ? null : typeof item.model === "string" && MODEL_RE.test(item.model) ? item.model : undefined;
    if (model === undefined) problems.push("model is not a valid model name");
    const tools = names(item.tools);
    const skills = names(item.skills);
    if (tools === null) problems.push("tools must be a list of names (at most 100)");
    if (skills === null) problems.push("skills must be a list of names (at most 100)");
    const maxSeconds = intIn(item.max_seconds, 10, 900, 120);
    const maxSteps = intIn(item.max_steps, 1, 20, 6);
    const maxResult = intIn(item.max_result_chars, 200, 8000, 2000);
    if (item.enabled !== undefined && typeof item.enabled !== "boolean") problems.push("enabled must be true or false");
    if (maxSeconds === null) problems.push("max_seconds must be 10–900");
    if (maxSteps === null) problems.push("max_steps must be 1–20");
    if (maxResult === null) problems.push("max_result_chars must be 200–8000");
    if (problems.length) {
      errors.push(`Profile ${label}: ${problems.join("; ")}.`);
      return;
    }
    seen.add(id);
    profiles.push({ id, name, description: description ?? "", instruction, model: model ?? null, tools: tools ?? [], skills: skills ?? [], max_seconds: maxSeconds!, max_steps: maxSteps!, max_result_chars: maxResult!, ...(typeof item.enabled === "boolean" ? { enabled: item.enabled } : {}) });
  });
  return { profiles, errors };
}

/** Rencana impor: buat atau perbarui, plus tool dan skill yang tidak ada di komputer ini (ditolak backend untuk tool; skill hanya diperingatkan). */
export function planImport(profiles: ImportedProfile[], existing: SubagentProfile[], tools: SubagentTool[], skills: string[]): ImportPlanItem[] {
  const existingIds = new Set(existing.map((profile) => profile.id));
  const selectable = new Set(tools.filter((tool) => tool.selectable).map((tool) => tool.name));
  const installed = new Set(skills);
  return profiles.map((profile) => ({
    profile,
    action: existingIds.has(profile.id) ? "update" : "create",
    unknownTools: profile.tools.filter((name) => !selectable.has(name)),
    unknownSkills: profile.skills.filter((name) => !installed.has(name)),
  }));
}

/** Tool yang tidak bisa dipilih dibuang sebelum dikirim (backend menolak seluruh profil bila ada satu saja). */
export function importPayload(item: ImportPlanItem): ProfileInput {
  const { id: _id, enabled, ...input } = item.profile;
  const payload: ProfileInput = { ...input, tools: input.tools.filter((name) => !item.unknownTools.includes(name)) };
  if (enabled !== undefined) payload.enabled = enabled;
  else if (item.action === "create") payload.enabled = false; // profil baru dari berkas tanpa `enabled` masuk MATI; pemilik menyalakannya sendiri
  return payload;
}
