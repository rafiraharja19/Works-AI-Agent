/** Klien tipis untuk tugas agent, tugas terjadwal, notifikasi, riwayat subagent, dan log audit. */

import { apiJson } from "@/lib/api";
import { formatWhen } from "@/lib/format-when";

const enc = encodeURIComponent;

// --- tugas agent (Run Manager) ----------------------------------------------------------------------------------------

export type TaskStatus = "running" | "completed" | "failed" | "cancelled" | "interrupted" | "budget_exceeded";

export type AgentTask = {
  id: string;
  kind: string;
  conversation_id: string | null;
  channel: string;
  status: TaskStatus;
  error: string | null;
  last_seq: number;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
};

export const tasksApi = {
  list: async (limit = 50) => (await apiJson<{ tasks: AgentTask[] }>(`/api/tasks?limit=${limit}`)).tasks,
  stop: (id: string) => apiJson(`/api/tasks/${enc(id)}/stop`, { method: "POST" }),
};

// --- tugas terjadwal ----------------------------------------------------------------------------------------------------

export type ScheduleKind = "once" | "interval" | "daily" | "weekly" | "cron";
export type JobStatus = "active" | "paused" | "done";
export type NotifyEvent = "completed" | "failed" | "needs_approval" | "missed";
export type Notify = { channels: string[]; on: NotifyEvent[] };

export type ScheduleJob = {
  id: string;
  name: string;
  instruction: string;
  schedule_kind: ScheduleKind;
  schedule_spec: Record<string, unknown>;
  status: JobStatus;
  catch_up: "skip" | "run_once";
  max_seconds: number;
  max_steps: number;
  notify: Notify;
  mode?: JobMode;
  bot_mode?: JobMode | null;
  next_run_at: string | null;
  last_run_at: string | null;
};

export type JobMode = "manual" | "plan" | "auto" | "full_access";

export type JobInput = {
  name: string;
  instruction: string;
  schedule_kind: ScheduleKind;
  schedule_spec: Record<string, unknown>;
  catch_up: "skip" | "run_once";
  max_seconds: number;
  max_steps: number;
  notify: Notify;
  mode?: JobMode;
};

export type JobRun = {
  id: string;
  job_id: string;
  scheduled_for: string | null;
  started_at: string | null;
  finished_at: string | null;
  trigger: "schedule" | "manual" | "catch_up";
  status: string;
  task_id: string | null;
  conversation_id?: string | null;
  result_text: string | null;
  error: string | null;
};

export type NotificationChannels = { available: string[]; planned: string[]; events: NotifyEvent[] };

export type AppNotification = {
  id: number;
  created_at: string;
  job_id: string | null;
  run_id: string | null;
  event: string;
  channel: string;
  title: string;
  body: string;
  read_at: string | null;
  conversation_id?: string | null;
};

export const ENVELOPE_TOOLS = ["list_dir", "read_file", "search_files", "write_file", "edit", "apply_patch", "move_files", "run_shell"] as const;
export type EnvelopeTool = (typeof ENVELOPE_TOOLS)[number];

/** Amplop izin satu jadwal (Fase 18.5b). */
export type EnvelopeInput = { read_folders: string[]; write_folders: string[]; tools: EnvelopeTool[]; shell_patterns: string[]; max_actions: number };
export type EnvelopeStatus = { envelope: EnvelopeInput | null; hash: string | null; approved: boolean; approved_at: string | null; summary: string | null };

export const envelopeApi = {
  get: (id: string) => apiJson<EnvelopeStatus>(`/api/schedule/jobs/${enc(id)}/envelope`),
  put: (id: string, input: EnvelopeInput) => apiJson<EnvelopeStatus>(`/api/schedule/jobs/${enc(id)}/envelope`, { method: "PUT", json: input }),
  approve: (id: string, hash: string) => apiJson<EnvelopeStatus>(`/api/schedule/jobs/${enc(id)}/envelope/approve`, { method: "POST", json: { hash } }),
  clear: (id: string) => apiJson(`/api/schedule/jobs/${enc(id)}/envelope`, { method: "DELETE" }),
};

export const scheduleApi = {
  list: async () => (await apiJson<{ jobs: ScheduleJob[] }>("/api/schedule/jobs")).jobs,
  create: (input: JobInput) => apiJson<ScheduleJob>("/api/schedule/jobs", { method: "POST", json: input }),
  update: (id: string, input: Partial<JobInput>) => apiJson<ScheduleJob>(`/api/schedule/jobs/${enc(id)}`, { method: "PATCH", json: input }),
  remove: (id: string) => apiJson(`/api/schedule/jobs/${enc(id)}`, { method: "DELETE" }),
  pause: (id: string) => apiJson(`/api/schedule/jobs/${enc(id)}/pause`, { method: "POST" }),
  resume: (id: string) => apiJson(`/api/schedule/jobs/${enc(id)}/resume`, { method: "POST" }),
  runNow: (id: string) => apiJson<{ run_id: string }>(`/api/schedule/jobs/${enc(id)}/run-now`, { method: "POST" }),
  runs: async (id: string) => (await apiJson<{ runs: JobRun[] }>(`/api/schedule/jobs/${enc(id)}/runs?limit=20`)).runs,
  stopRun: (runId: string) => apiJson(`/api/schedule/runs/${enc(runId)}/stop`, { method: "POST" }),
  preview: (kind: ScheduleKind, spec: Record<string, unknown>, count = 3) =>
    apiJson<{ schedule_spec: Record<string, unknown>; next: string[]; timezone: string }>("/api/schedule/preview", { method: "POST", json: { schedule_kind: kind, schedule_spec: spec, count } }),
  channels: () => apiJson<NotificationChannels>("/api/notifications/channels"),
  notifications: async () => (await apiJson<{ notifications: AppNotification[] }>("/api/notifications?limit=100")).notifications,
  markRead: (id?: number) => apiJson("/api/notifications/read", { method: "POST", json: id === undefined ? {} : { id } }),
};

// --- riwayat subagent dan log audit ---------------------------------------------------------------------------------------

export type SubagentRun = {
  id: string;
  parent_task_id: string | null;
  conversation_id: string | null;
  profile_id: string | null;
  profile_name: string | null;
  instruction: string;
  model: string | null;
  status: string;
  tools: string[];
  result_text: string | null;
  error: string | null;
  tokens?: number | null;
  created_at: string;
  finished_at: string | null;
  /** 11.1l: id dan nama profil run yang ditunggu (status `waiting`); null bila tidak menunggu. */
  waiting_for_run_id?: string | null;
  waiting_for_profile?: string | null;
};

export type AuditEntry = {
  id: number;
  created_at: string;
  channel: string;
  task_id: string | null;
  conversation_id: string | null;
  actor: "agent" | "user" | "system";
  tool: string;
  tier: string;
  decision: string;
  summary: string | null;
  detail: string | null;
};

/** Satu langkah run subagen (frame tool_activity yang dicatat backend, 14b.B4b). */
export type SubagentEvent = { seq: number; created_at: string; id?: string; name?: string; kind?: string; summary?: string; status?: string };

export const historyApi = {
  subagentEvents: async (runId: string) => (await apiJson<{ events: SubagentEvent[] }>(`/api/subagents/runs/${enc(runId)}/events?limit=400`)).events,
  stopSubagentRun: (runId: string) => apiJson(`/api/subagents/runs/${enc(runId)}/stop`, { method: "POST" }),
  subagentRuns: async (parentTaskId?: string) => (await apiJson<{ runs: SubagentRun[] }>(`/api/subagents/runs?limit=100${parentTaskId ? `&parent_task_id=${enc(parentTaskId)}` : ""}`)).runs,
  audit: async (tool?: string) => (await apiJson<{ entries: AuditEntry[] }>(`/api/audit?limit=200${tool ? `&tool=${enc(tool)}` : ""}`)).entries,
};

// --- bentuk jadwal --------------------------------------------------------------------------------------------------------

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

export type ScheduleForm = {
  kind: ScheduleKind;
  at: string; // datetime-local
  everyMinutes: string;
  time: string; // HH:MM
  days: number[];
  cron: string;
};

export const EMPTY_SCHEDULE: ScheduleForm = { kind: "daily", at: "", everyMinutes: "60", time: "09:00", days: [0], cron: "0 9 * * 1-5" };

/** Susun `schedule_spec` dari formulir; `null` bila isian belum lengkap/valid (backend tetap memvalidasi). */
export function buildScheduleSpec(form: ScheduleForm): Record<string, unknown> | null {
  switch (form.kind) {
    case "once": {
      if (!form.at) return null;
      const date = new Date(form.at);
      return Number.isNaN(date.getTime()) ? null : { at: date.toISOString() };
    }
    case "interval": {
      const every = Number.parseInt(form.everyMinutes, 10);
      return Number.isInteger(every) && every >= 1 ? { every_minutes: every } : null;
    }
    case "daily":
      return /^\d{2}:\d{2}$/.test(form.time) ? { time: form.time } : null;
    case "weekly":
      return form.days.length > 0 && /^\d{2}:\d{2}$/.test(form.time) ? { days: [...form.days].sort(), time: form.time } : null;
    case "cron":
      return form.cron.trim().split(/\s+/).length === 5 ? { expr: form.cron.trim() } : null;
  }
}

/** Ringkasan jadwal yang mudah dibaca. */
export function describeSchedule(kind: ScheduleKind, spec: Record<string, unknown>): string {
  switch (kind) {
    case "once":
      return `Once at ${formatWhen(String(spec.at), { time: true })}`;
    case "interval":
      return `Every ${spec.every_minutes} minutes`;
    case "daily":
      return `Every day at ${spec.time}`;
    case "weekly":
      return `${((spec.days as number[]) ?? []).map((d) => WEEKDAYS[d]?.slice(0, 3)).join(", ")} at ${spec.time}`;
    case "cron":
      return `Cron: ${spec.expr}`;
  }
}

/** Isi formulir dari tugas yang sudah ada (untuk mengubah). */
export function scheduleFormFrom(job: Pick<ScheduleJob, "schedule_kind" | "schedule_spec">): ScheduleForm {
  const spec = job.schedule_spec;
  const base = { ...EMPTY_SCHEDULE, kind: job.schedule_kind };
  switch (job.schedule_kind) {
    case "once": {
      const date = new Date(String(spec.at));
      const pad = (n: number) => String(n).padStart(2, "0");
      return { ...base, at: Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}` };
    }
    case "interval":
      return { ...base, everyMinutes: String(spec.every_minutes ?? 60) };
    case "daily":
      return { ...base, time: String(spec.time ?? "09:00") };
    case "weekly":
      return { ...base, time: String(spec.time ?? "09:00"), days: ((spec.days as number[]) ?? [0]).slice() };
    case "cron":
      return { ...base, cron: String(spec.expr ?? "") };
  }
}

// --- feed aktivitas terpadu (15.11) -----------------------------------------------------------------------------------

export type ActivityStatus = "running" | "waiting" | "paused" | "done" | "failed" | "cancelled";
export type ActivitySource = "task" | "job_run" | "subagent_run" | "background_run" | "workflow_run" | "agent_run" | "goal" | "pending" | "process";

export type ActivityItem = {
  source: ActivitySource;
  id: string;
  status: ActivityStatus;
  reason: string | null;
  title: string;
  summary: string;
  conversation_id: string | null;
  created_at: string | null;
  updated_at: string | null;
  unread: boolean;
  /** Hanya status `waiting`. */
  waiting_kind?: "question" | "approval";
};

export type ActivityFeed = { items: ActivityItem[]; total: number; waiting_count: number; unread_count: number };

export const activityApi = {
  list: (limit = 100) => apiJson<ActivityFeed>(`/api/activity?limit=${limit}`),
  markRead: (items: { source: string; id: string }[]) => apiJson<{ changed: number }>("/api/activity/read", { method: "POST", json: { items } }),
};
