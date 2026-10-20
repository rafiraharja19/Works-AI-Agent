import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api";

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
 * Satu baris umpan balik per pesan. Memilih nilai yang sama menghapusnya; mengganti nilai memperbarui baris yang ada
 * (komentar dipertahankan).
 */
export function useAiFeedback(messageId: string) {
  const [value, setValue] = useState<FeedbackValue | null>(null);
  const [saving, setSaving] = useState(false);
  const url = `/api/messages/${encodeURIComponent(messageId)}/feedback`;

  useEffect(() => {
    let alive = true;
    apiJson<{ feedback: { feedback: FeedbackValue } | null }>(url)
      .then(({ feedback }) => {
        if (alive) setValue(feedback ? feedback.feedback : null);
      })
      .catch((error) => console.error("[ai_response_feedback] load", error));
    return () => {
      alive = false;
    };
  }, [url]);

  const submit = useCallback(
    async (next: FeedbackValue): Promise<boolean> => {
      const previous = value;
      const target = previous === next ? null : next;
      setValue(target);
      setSaving(true);
      try {
        if (target === null) await apiJson(url, { method: "DELETE" });
        else await apiJson(url, { method: "PUT", json: { value: target } });
        return true;
      } catch (error) {
        console.error("[ai_response_feedback] save", error);
        setValue(previous); // kembalikan ikon bila gagal
        return false;
      } finally {
        setSaving(false);
      }
    },
    [value, url],
  );

  const saveComment = useCallback(
    async (comment: FeedbackComment | string): Promise<boolean> => {
      const serialized = typeof comment === "string" ? comment : serializeFeedbackComment(comment);
      try {
        await apiJson(url, { method: "PATCH", json: { comment: serialized } });
        return true;
      } catch (error) {
        console.error("[ai_response_feedback] save comment", error);
        return false;
      }
    },
    [url],
  );

  return { value, submit, saveComment, saving, enabled: true };
}
