import { useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";
import { sanitizeAskUserQuestions, type AskUserQuestionItem } from "@/lib/chat-sse";
import type { InboxGrant, InboxItem } from "@/lib/inbox-api";

type Pending = { pending_question: { id: string; questions: { question: string; multiSelect?: boolean; rank?: boolean; input_type?: string | null; tool?: string; desktop_only?: boolean; options?: { id?: string; label?: string }[] }[] } | null };
export type QuestionChoices = { pendingId: string; question: string; options: { label: string }[] };

/** I-05: bacaan sama dengan chat (`pending-question`); hanya pertanyaan satu pilihan murni yang dijawab di Inbox, selebihnya tetap lewat "Open chat". */
export function pickChoices(data: Pending | undefined): QuestionChoices | null {
  const pending = data?.pending_question;
  const [only] = pending?.questions ?? [];
  if (!pending || pending.questions.length !== 1 || !only || only.multiSelect || only.rank || only.input_type || only.tool === "request_secret") return null;
  // Kartu akses di luar folder disetujui lewat kartunya di chat (dialog komputer); dari Inbox hanya bisa ditolak.
  const options = (only.options ?? []).filter((option): option is { id?: string; label: string } => Boolean(option.label) && (!only.desktop_only || option.id === "deny"));
  return options.length ? { pendingId: pending.id, question: only.question, options } : null;
}

function usePending(item: InboxItem): Pending | undefined {
  const enabled = item.kind === "question" && item.actionable && !item.done && !item.decision && item.link.route === "chat" && Boolean(item.link.conversation);
  const query = useQuery({
    queryKey: ["inbox-pending-question", item.id],
    queryFn: () => apiJson<Pending>(`/api/conversations/${encodeURIComponent(item.link.conversation as string)}/pending-question`),
    enabled,
    retry: false,
  });
  return enabled ? query.data : undefined;
}

export function useQuestionChoices(item: InboxItem): QuestionChoices | null {
  return pickChoices(usePending(item));
}

/** 26.5: permintaan rahasia yang menunggu; Inbox menampilkan kartunya sendiri, bukan tombol opsi. */
export function pickSecretRequest(data: Pending | undefined): { pendingId: string; question: AskUserQuestionItem } | null {
  const pending = data?.pending_question;
  if (!pending || pending.questions.length !== 1) return null;
  const [question] = sanitizeAskUserQuestions(pending.questions);
  return question?.tool === "request_secret" ? { pendingId: pending.id, question } : null;
}

export function useSecretRequest(item: InboxItem) {
  return pickSecretRequest(usePending(item));
}

/** I-06: kalimat untuk usulan izin job; pola regex mentah dari backend tidak pernah tampil. */
export function grantSentence(grant: InboxGrant, target: string): string {
  const { adds } = grant;
  const shown = (command: string) => `\`${command}\``;
  if (adds?.shell_patterns?.length) return `Always allow ${target ? shown(target) : "this command"} for this job`;
  if (adds?.write_folders?.length) return `Always allow changes in ${adds.write_folders.join(", ")} for this job`;
  if (adds?.read_folders?.length) return `Always allow reading ${adds.read_folders.join(", ")} for this job`;
  return "Always allow this for this job";
}
