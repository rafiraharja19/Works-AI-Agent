import { supabase } from "@/integrations/supabase/client";
import { queryOptions } from "@tanstack/react-query";
import { categoryMeta, type EventCategory } from "@/lib/works-data";

export interface Reminder {
  id: string;
  title: string;
  course: string;
  category: EventCategory;
  day_label: string;
  date_label: string;
  time_label: string;
  location: string;
  location_url: string | null;
  attachment_url: string | null;
  attachment_name: string | null;
  detail: string;
  at: string;
  is_due_tomorrow: boolean;
  /** @deprecated shared flag — use reminder_completions (per user) instead. */
  is_completed: boolean;
  allow_submission: boolean;
  requires_file_submission: boolean;
  visibility_start: string | null;
  visibility_end: string | null;
  republish_until: string | null;
  created_by: string | null;
  created_by_name: string;
  created_by_role: string;
  created_by_whatsapp: string;
}

/**
 * Student-facing visibility rules:
 * - past-deadline agendas disappear (auto-takedown),
 * - unless an admin republished them and that window is still open,
 * - and any explicit visibility window must contain "now".
 */
export function isReminderVisible(reminder: Reminder, now: Date = new Date()): boolean {
  const ts = now.getTime();
  if (reminder.visibility_start && ts < new Date(reminder.visibility_start).getTime()) return false;
  if (reminder.visibility_end) {
    return ts <= new Date(reminder.visibility_end).getTime();
  }
  if (reminder.republish_until && ts <= new Date(reminder.republish_until).getTime()) return true;
  return ts <= new Date(reminder.at).getTime();
}

export function isReminderExpired(reminder: Reminder, now: Date = new Date()): boolean {
  return !isReminderVisible(reminder, now);
}


export interface Submission {
  id: string;
  reminder_id: string;
  user_id: string;
  student_name: string;
  file_name: string;
  file_size: number;
  file_path: string;
  created_at: string;
}

export const SUBMISSION_BUCKET = "task-submissions";
export const MAX_SUBMISSION_BYTES = 5 * 1024 * 1024;

export async function fetchReminders(): Promise<Reminder[]> {
  const { data, error } = await supabase
    .from("reminders")
    .select("*")
    .order("at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Reminder[];
}

export const remindersQuery = queryOptions({
  queryKey: ["reminders"],
  queryFn: fetchReminders,
  staleTime: 10_000,
});

export async function fetchSubmissions(reminderIds?: string[]): Promise<Submission[]> {
  let q = supabase.from("task_submissions").select("*").order("created_at", { ascending: false });
  if (reminderIds && reminderIds.length > 0) q = q.in("reminder_id", reminderIds);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Submission[];
}

export const submissionsQuery = queryOptions({
  queryKey: ["task_submissions"],
  queryFn: () => fetchSubmissions(),
  staleTime: 10_000,
});

export function searchReminders(query: string, list: Reminder[]): Reminder[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  if (q === "!semua") return list;
  const byKeyword = (Object.keys(categoryMeta) as EventCategory[]).find(
    (c) => categoryMeta[c].keyword === q,
  );
  if (byKeyword) return list.filter((e) => e.category === byKeyword);
  return list.filter((e) =>
    [e.title, e.course, e.detail, e.location, e.day_label, e.created_by_name]
      .join(" ")
      .toLowerCase()
      .includes(q),
  );
}

export function whatsappHref(reminder: Reminder) {
  const wa = (reminder.created_by_whatsapp || "").replace(/\D/g, "");
  const text = encodeURIComponent(`Halo, saya kurang paham dengan pengingat ${reminder.title}`);
  return wa ? `https://wa.me/${wa}?text=${text}` : `https://wa.me/?text=${text}`;
}
