import { useQuery } from "@tanstack/react-query";
import { apiJson } from "@/lib/api";
import type { InboxGrant, InboxItem } from "@/lib/inbox-api";

type Pending = { pending_question: { id: string; questions: { question: string; multiSelect?: boolean; rank?: boolean; input_type?: string | null; options?: { label?: string }[] }[] } | null };
export type QuestionChoices = { pendingId: string; question: string; options: { label: string }[] };

/** I-05: bacaan sama dengan chat (`pending-question`); hanya pertanyaan satu pilihan murni yang dijawab di Inbox, selebihnya tetap lewat "Open chat". */
export function pickChoices(data: Pending | undefined): QuestionChoices | null {
  const pending = data?.pending_question;
  const [only] = pending?.questions ?? [];
  if (!pending || pending.questions.length !== 1 || !only || only.multiSelect || only.rank || only.input_type) return null;
  const options = (only.options ?? []).filter((option): option is { label: string } => Boolean(option.label));
  return options.length ? { pendingId: pending.id, question: only.question, options } : null;
}

export function useQuestionChoices(item: InboxItem): QuestionChoices | null {
  const enabled = item.kind === "question" && item.actionable && !item.done && !item.decision && item.link.route === "chat" && Boolean(item.link.conversation);
  const query = useQuery({
    queryKey: ["inbox-pending-question", item.id],
    queryFn: () => apiJson<Pending>(`/api/conversations/${encodeURIComponent(item.link.conversation as string)}/pending-question`),
    enabled,
    retry: false,
  });
  return enabled ? pickChoices(query.data) : null;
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
