import type { AskUserQuestionItem } from "@/lib/chat-sse";

export type CardKind = "question" | "approval" | "plan";

export function cardKind(question: AskUserQuestionItem): CardKind {
  if (question.kind) return question.kind;
  return "question";
}

const TOOL_TITLES: Record<string, string> = {
  run_shell: "Run command",
  execute_code: "Run code",
  write_file: "Write file",
  edit_file: "Edit file",
  outside_access: "Access a folder",
  secret_file_access: "Secret file",
  coding_agent: "Run the coding agent",
};

/** Lingkup dialog untuk sebuah jawaban kartu izin; `null` = menolak (cermin `tools_local.approval_choice`). */
export function approvalScope(value: string | undefined): "once" | "session" | null {
  if (value === "approve" || value === "Allow once") return "once";
  return value === "approve_session" || value === "Allow for this chat" ? "session" : null;
}

export function approvalTitle(tool?: string): string {
  return (tool && TOOL_TITLES[tool]) || "Allow this action?";
}

/** Teks penanda kartu izin dari giliran bertaint web; `null` bila tidak bertaint. Origin hanya untuk sumber `web:<host>`. */
export function taintLabel(source?: string): string | null {
  if (!source || source.startsWith("channel_screen:")) return null;
  const host = source.startsWith("web:") && source !== "web:attachment" ? source.slice(4) : "";
  return `From untrusted web content${host ? ` · ${host}` : ""}`;
}

export type ParsedPlan = { goal: string; steps: Array<{ text: string; paths: string[]; commands: string[] }>; risks: string[]; rollback: string };

/** Membaca teks rencana dari backend (`tools_plan.render`): Goal / Steps / Risks / Rollback. `null` bila bentuknya tak dikenali (kartu lalu tampil sebagai teks biasa). */
export function parsePlan(text: string): ParsedPlan | null {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((line) => line.startsWith("Goal: "));
  if (start < 0) return null;
  const plan: ParsedPlan = { goal: lines[start]!.slice(6).trim(), steps: [], risks: [], rollback: "" };
  let section: "steps" | "risks" | null = null;
  for (const line of lines.slice(start + 1)) {
    if (line === "Steps:") section = "steps";
    else if (line === "Risks:") section = "risks";
    else if (line.startsWith("Rollback: ")) {
      section = null;
      plan.rollback = line.slice(10).trim();
    } else if (section === "steps") {
      const numbered = /^\d+\.\s+(.*)$/.exec(line);
      if (numbered) plan.steps.push({ text: numbered[1]!, paths: [], commands: [] });
      else if (line.startsWith("   path: ")) plan.steps.at(-1)?.paths.push(line.slice(9));
      else if (line.startsWith("   run: ")) plan.steps.at(-1)?.commands.push(line.slice(8));
    } else if (section === "risks" && line.startsWith("- ")) plan.risks.push(line.slice(2));
  }
  return plan.goal && plan.steps.length > 0 ? plan : null;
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
