import type { AskUserQuestionItem } from "@/lib/chat-sse";

export type CardKind = "question" | "approval" | "plan";

export function cardKind(question: AskUserQuestionItem): CardKind {
  if (question.kind) return question.kind;
  if (question.header === "Persetujuan") return "approval";
  if (question.header === "Plan") return "plan";
  return "question";
}

const TOOL_TITLES: Record<string, string> = {
  run_shell: "Run command",
  execute_code: "Run code",
  write_file: "Write a file",
  edit_file: "Edit a file",
  outside_access: "Access a folder",
  coding_agent: "Run the coding agent",
};

export function approvalTitle(tool?: string): string {
  return (tool && TOOL_TITLES[tool]) || "Allow this action?";
}

/** Sisa detik kartu izin; `null` bila tidak ada batas, `0` bila sudah lewat. */
export function remainingSeconds(expiresAt: string | null | undefined, nowMs: number): number | null {
  if (!expiresAt) return null;
  const at = Date.parse(expiresAt);
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - nowMs) / 1000));
}

export function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
