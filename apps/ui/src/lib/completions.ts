import { useMemo } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/integrations/supabase/client";
import type { EventCategory } from "@/lib/tasku-data";

export interface Completion {
  id: string;
  reminder_id: string;
  user_id: string;
  category: EventCategory;
  completed_at: string;
}

export async function fetchMyCompletions(userId?: string): Promise<Completion[]> {
  if (!userId) return [];
  const { data, error } = await supabase
    .from("reminder_completions")
    .select("id, reminder_id, user_id, category, completed_at")
    .eq("user_id", userId)
    .order("completed_at", { ascending: false });
  if (error) {
    console.error("[completions] fetch failed", error);
    throw error;
  }
  return (data ?? []) as Completion[];
}

export const completionsQuery = (userId?: string) =>
  queryOptions({
    queryKey: ["reminder_completions", userId ?? "anon"],
    queryFn: () => fetchMyCompletions(userId),
    enabled: Boolean(userId),
    staleTime: 10_000,
  });

/** Idempotently mark a reminder done for the current user. */
export async function markCompleted(reminderId: string, userId: string, category: EventCategory) {
  const { error } = await supabase
    .from("reminder_completions")
    .upsert(
      { reminder_id: reminderId, user_id: userId, category, completed_at: new Date().toISOString() },
      { onConflict: "user_id,reminder_id" },
    );
  if (error) {
    console.error("[completions] markCompleted failed", {
      reminderId,
      userId,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    throw error;
  }
}

export async function unmarkCompleted(reminderId: string, userId: string) {
  const { error } = await supabase
    .from("reminder_completions")
    .delete()
    .eq("reminder_id", reminderId)
    .eq("user_id", userId);
  if (error) {
    console.error("[completions] unmarkCompleted failed", {
      reminderId,
      userId,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    throw error;
  }
}

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Consecutive days (ending today or yesterday) with at least one completion. */
export function computeStreak(completions: Completion[], now: Date = new Date()): number {
  const days = new Set(completions.map((c) => dayKey(c.completed_at)));
  if (days.size === 0) return 0;
  const cursor = new Date(now);
  if (!days.has(dayKey(cursor.toISOString()))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!days.has(dayKey(cursor.toISOString()))) return 0;
  }
  let streak = 0;
  while (days.has(dayKey(cursor.toISOString()))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/* ---------------------------------------------------------------------------
 * React helpers — completion status is PER USER (rows in reminder_completions),
 * never the shared reminders.is_completed column.
 * ------------------------------------------------------------------------ */

/** Set of reminder ids the signed-in user has marked done. */
export function useCompletedIds(): Set<string> {
  const { user } = useAuth();
  const { data } = useQuery(completionsQuery(user?.id));
  return useMemo(() => new Set((data ?? []).map((c) => c.reminder_id)), [data]);
}

export function useIsCompleted(reminderId: string): boolean {
  return useCompletedIds().has(reminderId);
}

/** Toggle personal completion for one reminder. */
export function useToggleCompletion(reminderId: string, category: EventCategory, done: boolean) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("not signed in");
      if (done) await unmarkCompleted(reminderId, user.id);
      else await markCompleted(reminderId, user.id, category);
    },
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["reminder_completions", user?.id ?? "anon"] }),
  });
}
