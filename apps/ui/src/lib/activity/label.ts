import { resultCount, type GroupSummary, type ToolActivityItem, type ToolKind } from "@/lib/activity/model";

const ORDER: ToolKind[] = ["shell", "read", "edit", "write", "search", "fetch", "mcp", "browser", "memory", "preference", "other"];

/** Kalimat progresif tool yang sedang berjalan, per jenis. */
const RUNNING_LABEL: Record<ToolKind, string> = {
  shell: "Running a command…",
  read: "Reading files…",
  edit: "Editing files…",
  write: "Writing files…",
  search: "Searching…",
  fetch: "Reading a web page…",
  mcp: "Using a tool…",
  browser: "Using the browser…",
  memory: "Saving a memory…",
  preference: "Saving a preference…",
  other: "Working…",
  steer: "Working…",
};
export const runningLabel = (kind: ToolKind): string => RUNNING_LABEL[kind];

type Counted = { one: string; many: (n: number) => string };
/** Label grup selesai ("Ran 3 commands"). */
const PAST_LABEL: Record<ToolKind, Counted> = {
  shell: { one: "Ran 1 command", many: (n) => `Ran ${n} commands` },
  read: { one: "Read 1 file", many: (n) => `Read ${n} files` },
  edit: { one: "Edited 1 file", many: (n) => `Edited ${n} files` },
  write: { one: "Wrote 1 file", many: (n) => `Wrote ${n} files` },
  search: { one: "Searched 1 time", many: (n) => `Searched ${n} times` },
  fetch: { one: "Read 1 web page", many: (n) => `Read ${n} web pages` },
  mcp: { one: "Used 1 tool", many: (n) => `Used ${n} tools` },
  browser: { one: "Used the browser 1 time", many: (n) => `Used the browser ${n} times` },
  memory: { one: "Saved 1 memory", many: (n) => `Saved ${n} memories` },
  preference: { one: "Saved 1 preference", many: (n) => `Saved ${n} preferences` },
  other: { one: "Ran 1 tool", many: (n) => `Ran ${n} tools` },
  steer: { one: "Added 1 note", many: (n) => `Added ${n} notes` },
};
/** Ringkasan giliran selesai (huruf kecil). */
const TURN_LABEL: Record<ToolKind, Counted> = {
  shell: { one: "ran 1 command", many: (n) => `ran ${n} commands` },
  read: { one: "read 1 file", many: (n) => `read ${n} files` },
  edit: { one: "edited 1 file", many: (n) => `edited ${n} files` },
  write: { one: "wrote 1 file", many: (n) => `wrote ${n} files` },
  search: { one: "searched 1 time", many: (n) => `searched ${n} times` },
  fetch: { one: "read 1 web page", many: (n) => `read ${n} web pages` },
  mcp: { one: "used 1 tool", many: (n) => `used ${n} tools` },
  browser: { one: "used the browser 1 time", many: (n) => `used the browser ${n} times` },
  memory: { one: "saved 1 memory", many: (n) => `saved ${n} memories` },
  preference: { one: "saved 1 preference", many: (n) => `saved ${n} preferences` },
  other: { one: "ran 1 tool", many: (n) => `ran ${n} tools` },
  steer: { one: "added 1 note", many: (n) => `added ${n} notes` },
};
const counted = (label: Counted, n: number) => (n === 1 ? label.one : label.many(n));

export type LabelPart = { text: string; added?: number; removed?: number; note?: string };

/** Judul tool MCP untuk satu baris: "GitHub · create_pull_request" (target backend sudah "server · tool"; data lain digabung dengan server). */
export function mcpTitle(item: ToolActivityItem): string {
  const target = item.target ?? item.name;
  return item.server && !target.includes(" · ") ? `${item.server} · ${target}` : target;
}

/** Jumlah entri hasil `list_dir` untuk baris "Listed D:/Docs · 14 items" (mockup chat-stream); null bila tak ada pratinjau. */
export function listedCount(item: ToolActivityItem): number | null {
  const lines = (item.result_preview ?? "").split(/\r?\n/).filter((line) => line.trim().length > 0).length;
  return lines > 0 ? lines : null;
}

/**
 * Label grup (mockup G4a): bagian per jenis "hitungan + jenis" + statistik + catatan, mis. "Edited 1 file" +4 −1, "Searched the web" · 2 results.
 * Berjalan: kalimat progresif ("Running a command…"). Satu tool MCP: "GitHub · create_pull_request".
 */
export function groupLabelParts(items: readonly ToolActivityItem[], summary: GroupSummary): LabelPart[] {
  if (summary.status === "waiting") return [{ text: "Waiting for your approval…" }];
  if (summary.status === "running") {
    const running = [...items].reverse().find((item) => item.status === "running");
    return [{ text: runningLabel(running?.kind ?? "other") }];
  }
  if (items.length === 1 && items[0]!.kind === "mcp") return [{ text: mcpTitle(items[0]!) }];
  return ORDER.filter((kind) => summary.counts[kind]).map((kind) => {
    const n = summary.counts[kind] ?? 0;
    const inKind = items.filter((item) => item.kind === kind);
    if (kind === "search" && inKind.every((item) => item.name === "web_search")) {
      const results = inKind.reduce((sum, item) => sum + resultCount(item), 0);
      return { text: "Searched the web", note: results > 0 ? (results === 1 ? "1 result" : `${results} results`) : undefined };
    }
    const text = counted(PAST_LABEL[kind], n);
    return kind === "edit" ? { text, added: summary.added, removed: summary.removed } : { text };
  });
}

/** Teks datar label grup (gabungan bagian + "· N failed" + "· Stopped"), dipakai tes dan nama aksesibel. */
export function groupLabel(items: readonly ToolActivityItem[], summary: GroupSummary): string {
  const parts = groupLabelParts(items, summary);
  if (summary.status !== "done") return parts[0]!.text;
  const label = parts
    .map((part) => [part.text, part.added || part.removed ? `+${part.added ?? 0} −${part.removed ?? 0}` : "", part.note ? `· ${part.note}` : ""].filter(Boolean).join(" "))
    .join(", ");
  const suffix = [summary.failed > 0 ? `${summary.failed} failed` : "", summary.cancelled > 0 ? "Stopped" : ""].filter(Boolean);
  return suffix.length > 0 ? `${label} · ${suffix.join(" · ")}` : label;
}

// Urutan ringkasan giliran mengikuti mockup: perubahan dulu, lalu baca, lalu perintah.
const TURN_ORDER: ToolKind[] = ["edit", "write", "read", "shell", "search", "fetch", "mcp", "browser", "memory", "preference", "other"];

/** Ringkasan giliran selesai (14b.9e/G3), huruf kecil dipisah " · ": "edited 1 file +4 −1 · read 3 files · ran 4 commands · 1 failed". */
export function turnSummaryLabel(summary: GroupSummary): string {
  const parts = TURN_ORDER.filter((kind) => summary.counts[kind]).map((kind) => {
    const n = summary.counts[kind] ?? 0;
    const text = counted(TURN_LABEL[kind], n);
    return kind === "edit" && (summary.added || summary.removed) ? `${text} +${summary.added} −${summary.removed}` : text;
  });
  if (summary.failed > 0) parts.push(`${summary.failed} failed`);
  if (summary.cancelled > 0) parts.push("stopped");
  return parts.join(" · ");
}

/** Teks kegagalan kartu aktivitas: kode yang punya kalimat jelas dipetakan, sisanya "Failed (kode)". */
/** 31d.2: penolakan Full access dalam bahasa orang awam; kalimat untuk model ("Tell the owner…") dibuang. */
export function refusalText(item: { error_code?: string | null; result_preview?: string | null }): string | null {
  if (item.error_code !== "denied_in_full_access") return null;
  const preview = item.result_preview ?? "";
  if (preview.includes("untrusted outside content")) return "Refused: this turn read web or other outside content, so commands and sending data out are blocked. Send a new message to run this step.";
  return preview.replace(/\s*Tell the owner why this step did not run\.?\s*$/, "") || "Refused: this step is not allowed in Full access.";
}

/** Rincian kartu penolakan: teks teknis dibuang bila kalimat biasanya sudah memuat seluruhnya. */
export function withoutRepeatedRefusal<T extends { result_preview?: string | null }>(item: T, refusal: string | null): T {
  return refusal && item.result_preview?.startsWith(refusal) ? { ...item, result_preview: null } : item;
}

export function failureText(item: { exit_code?: number | null; error_code?: string | null }): string {
  if (typeof item.exit_code === "number" && item.exit_code !== 0) return `exit ${item.exit_code}`;
  if (item.error_code === "approval_expired") return "Expired. The action was not run.";
  if (item.error_code === "main_chat_busy_folder") return "Folder is in use by another chat";
  return `Failed (${item.error_code ?? "error"})`;
}
