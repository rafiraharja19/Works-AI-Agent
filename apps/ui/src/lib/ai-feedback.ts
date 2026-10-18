import { useCallback, useEffect, useState } from "react";
import { appSupabase as supabase } from "@/lib/db/app-supabase";
import { useAuth } from "@/lib/auth-context";

export type FeedbackValue = "like" | "dislike";
export const FEEDBACK_REASON_SLUGS = [
  "salah_fakta",
  "tidak_relevan",
  "tidak_lengkap",
  "terlalu_panjang",
  "format_buruk",
  "laporan_berbahaya",
  "lainnya",
] as const;
export type FeedbackReason = (typeof FEEDBACK_REASON_SLUGS)[number];
export type FeedbackComment = { reasons: FeedbackReason[]; text?: string };

export function serializeFeedbackComment({ reasons, text }: FeedbackComment): string {
  const cleanText = text?.trim() ?? "";
  const prefix = reasons.length > 0 ? `[alasan: ${reasons.join(", ")}]` : "";
  return [prefix, cleanText].filter(Boolean).join(" ");
}

export function parseFeedbackComment(raw: string): FeedbackComment {
  const match = raw.match(/^\[alasan:\s*([^\]]*)\](?:\s*)?/i);
  if (!match) return { reasons: [], text: raw };
  const reasons = match[1]
    .split(",")
    .map((reason) => reason.trim())
    .filter((reason): reason is FeedbackReason =>
      (FEEDBACK_REASON_SLUGS as readonly string[]).includes(reason),
    );
  const text = raw.slice(match[0].length);
  return { reasons, ...(text ? { text } : {}) };
}

/**
 * One feedback row per (user, message). Toggling the same value removes it,
 * switching value updates the existing row thanks to the unique constraint.
 */
export function useAiFeedback(messageId: string) {
  const { user } = useAuth();
  const [value, setValue] = useState<FeedbackValue | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!user) {
      setValue(null);
      return;
    }
    void supabase
      .from("ai_response_feedback")
      .select("feedback")
      .eq("user_id", user.id)
      .eq("message_id", messageId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) console.error("[ai_response_feedback] load", error);
        if (alive && data) setValue(data.feedback as FeedbackValue);
      });
    return () => {
      alive = false;
    };
  }, [user, messageId]);

  const submit = useCallback(
    async (next: FeedbackValue): Promise<boolean> => {
      if (!user) return false;
      const previous = value;
      const target = previous === next ? null : next;
      setValue(target);
      setSaving(true);
      try {
        if (target === null) {
          const { error } = await supabase
            .from("ai_response_feedback")
            .delete()
            .eq("user_id", user.id)
            .eq("message_id", messageId);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from("ai_response_feedback")
            .upsert(
              { user_id: user.id, message_id: messageId, feedback: target },
              { onConflict: "user_id,message_id" },
            );
          if (error) throw error;
        }
        return true;
      } catch (error) {
        console.error("[ai_response_feedback] save", error);
        setValue(previous); // revert the icon state on failure
        return false;
      } finally {
        setSaving(false);
      }
    },
    [user, value, messageId],
  );

  const saveComment = useCallback(
    async (comment: FeedbackComment | string): Promise<boolean> => {
      if (!user) return false;
      const serialized =
        typeof comment === "string" ? comment : serializeFeedbackComment(comment);
      try {
        const { error } = await supabase
          .from("ai_response_feedback")
          .update({ comment: serialized })
          .eq("user_id", user.id)
          .eq("message_id", messageId);
        if (error) throw error;
        return true;
      } catch (error) {
        console.error("[ai_response_feedback] save comment", error);
        return false;
      }
    },
    [user, messageId],
  );

  return { value, submit, saveComment, saving, enabled: Boolean(user) };
}
