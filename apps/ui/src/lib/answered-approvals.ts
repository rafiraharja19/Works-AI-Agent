import type { AskUserQuestionAnswerInput, AskUserQuestionItem } from "@/lib/chat-sse";

/**
 * Jawaban izin yang baru diberikan, dikunci menurut target perintah. Stream menampilkan baris "Allowed once …" di depan grup tool yang memuat
 * target itu (mockup G4b). Hanya hidup selama aplikasi terbuka (tidak disimpan backend) dan tidak ikut direset saat pohon percakapan dimuat ulang.
 */
export type AnsweredApproval = { questions: AskUserQuestionItem[]; answers: AskUserQuestionAnswerInput[] };

const MAX = 50;
const answered = new Map<string, AnsweredApproval>();

export function rememberApproval(entry: AnsweredApproval): void {
  const target = entry.questions[0]?.target;
  if (!target) return;
  answered.delete(target);
  answered.set(target, entry);
  if (answered.size > MAX) answered.delete(answered.keys().next().value as string);
}

export function answeredApprovalFor(target: string | null | undefined): AnsweredApproval | undefined {
  return target ? answered.get(target) : undefined;
}
