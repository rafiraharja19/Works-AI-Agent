import type { ChatMessage } from "@/lib/chat/types";
import { cancelRunning } from "@/lib/activity/model";

/** Keadaan giliran yang dikirim backend lewat frame tersendiri (14b.9a): daftar todo, tujuan, tugas latar, dan status tugas. */
export type TodoItem = { content: string; status: "pending" | "in_progress" | "completed" };
export type GoalState = { phase: string; step: number; maxSteps: number; reason: string };
export type BackgroundTask = { id: string; title: string; status: string };

const TODO_STATUSES: ReadonlySet<string> = new Set(["pending", "in_progress", "completed"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Daftar todo utuh (frame menggantikan daftar lama); butir rusak dibuang, `null` bila bukan daftar. */
export function parseTodoItems(raw: unknown): TodoItem[] | null {
  if (!Array.isArray(raw)) return null;
  const items: TodoItem[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.content !== "string" || !entry.content.trim()) continue;
    if (typeof entry.status !== "string" || !TODO_STATUSES.has(entry.status)) continue;
    items.push({ content: entry.content, status: entry.status as TodoItem["status"] });
  }
  return items;
}

export function parseGoalUpdate(raw: unknown): GoalState | null {
  if (!isRecord(raw) || typeof raw.phase !== "string") return null;
  const step = typeof raw.step === "number" ? raw.step : 0;
  const maxSteps = typeof raw.max_steps === "number" ? raw.max_steps : 0;
  return { phase: raw.phase, step, maxSteps, reason: typeof raw.reason === "string" ? raw.reason : "" };
}

export function parseBackgroundUpdate(raw: unknown): BackgroundTask | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id) return null;
  return { id: raw.id, title: typeof raw.title === "string" ? raw.title : "", status: typeof raw.status === "string" ? raw.status : "running" };
}

/** Frame dengan id sama memperbarui di tempat; id baru ditambahkan di akhir. */
export function upsertBackground(list: readonly BackgroundTask[], item: BackgroundTask): BackgroundTask[] {
  const at = list.findIndex((entry) => entry.id === item.id);
  if (at < 0) return [...list, item];
  const next = [...list];
  next[at] = item;
  return next;
}

/**
 * Frame `task_status` menutup giliran yang tidak selesai normal. Dikembalikan tambalan pesan. Status yang
 * tidak dikenal (N14b-85) menutup giliran sebagai terputus: tidak streaming, aktivitas yang berjalan dibatalkan, pesan tidak tertahan.
 */
export function taskStatusPatch(
  frame: { status?: unknown; message?: unknown },
  message: Pick<ChatMessage, "text" | "toolActivity"> | undefined,
): Partial<ChatMessage> {
  const status = frame.status;
  const note = typeof frame.message === "string" && frame.message.trim() ? frame.message : undefined;
  const activity = message?.toolActivity ? { toolActivity: cancelRunning(message.toolActivity) } : {};
  const base = { streaming: false, reconnecting: false, ...activity };
  if (status === "cancelled") return { ...base, cancelled: true, streamStatus: "cancelled" };
  if (status === "failed") {
    const hasPartial = (message?.text ?? "").trim().length > 0;
    const text = note ?? "Sorry, something went wrong while processing your message.";
    return { ...base, streamStatus: "failed", ...(hasPartial ? { errorMessage: text } : { text, error: true }) };
  }
  // interrupted, budget_exceeded, dan status tak dikenal.
  return { ...base, streamStatus: "interrupted", ...(note ? { errorMessage: note } : {}) };
}

/** Satu run subagen dari delegasi (frame `subagent_activity`, 14b.9c). `status` apa adanya dari backend (completed, failed, ...). */
export type SubagentRun = { runId: string; profile: string; status: string; tokens: number | null; task?: string };

export function parseSubagentActivity(raw: unknown): SubagentRun | null {
  if (!isRecord(raw) || typeof raw.run_id !== "string" || !raw.run_id) return null;
  return {
    runId: raw.run_id,
    profile: typeof raw.profile === "string" && raw.profile ? raw.profile : "subagent",
    status: typeof raw.status === "string" ? raw.status : "completed",
    tokens: typeof raw.tokens === "number" && Number.isFinite(raw.tokens) ? raw.tokens : null,
    ...(typeof raw.task === "string" && raw.task.trim() ? { task: raw.task.trim() } : {}),
  };
}

/** Run dengan id sama diperbarui di tempat; urutan delegasi dipertahankan. */
export function upsertSubagent(list: readonly SubagentRun[], run: SubagentRun): SubagentRun[] {
  const at = list.findIndex((entry) => entry.runId === run.runId);
  if (at < 0) return [...list, run];
  const next = [...list];
  next[at] = run;
  return next;
}
