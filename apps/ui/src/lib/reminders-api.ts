import { apiJson } from "@/lib/api";

export type Reminder = {
  id: string;
  title: string;
  detail: string | null;
  category: string | null;
  due_at: string | null;
  is_completed: boolean;
  completed_at: string | null;
  priority: "low" | "medium" | "high";
  recurrence: "none" | "daily" | "weekly" | "monthly";
  tags: string[];
  created_at: string;
};

export type ReminderInput = {
  title: string;
  detail?: string | null;
  category?: string | null;
  due_at?: string | null;
  priority?: Reminder["priority"];
  recurrence?: Reminder["recurrence"];
};

const enc = encodeURIComponent;

export const remindersApi = {
  list: async (status: "all" | "pending" | "completed" = "all") =>
    (await apiJson<{ reminders: Reminder[]; has_more: boolean }>(`/api/reminders?status=${status}&limit=200`)).reminders,
  create: (input: ReminderInput) => apiJson<{ reminder: Reminder }>("/api/reminders", { method: "POST", json: input }),
  update: (id: string, changes: Partial<ReminderInput>) => apiJson<{ reminder: Reminder }>(`/api/reminders/${enc(id)}`, { method: "PATCH", json: changes }),
  complete: (id: string, isCompleted: boolean) => apiJson(`/api/reminders/${enc(id)}/complete`, { method: "POST", json: { is_completed: isCompleted } }),
  remove: (id: string) => apiJson(`/api/reminders/${enc(id)}`, { method: "DELETE" }),
};

/** `datetime-local` (waktu setempat, tanpa zona) ke ISO UTC untuk backend; kosong = tanpa tenggat. */
export function localToIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** ISO dari backend ke nilai `datetime-local` setempat. */
export function isoToLocalInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
