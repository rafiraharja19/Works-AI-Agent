import { apiJson } from "@/lib/api";

/** `/goal`, `/goal <tujuan>`, atau `/goal clear` di composer. Bukan perintah bila nama berbeda (`/goals`). */
export type GoalCommand = { kind: "status" } | { kind: "clear" } | { kind: "set"; text: string };

export function parseGoalCommand(text: string): GoalCommand | null {
  const match = /^\/goal(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  const arg = match[1]?.trim();
  if (!arg) return { kind: "status" };
  if (/^(clear|stop|off|cancel)$/i.test(arg)) return { kind: "clear" };
  return { kind: "set", text: arg.slice(0, 1000) };
}

export type GoalPhase = "working" | "judging" | "continue" | "waiting" | "done" | "stopped" | "paused";
export type Goal = { text: string; phase: GoalPhase; steps: number; tokens: number; max_steps: number; max_tokens: number; reason: string | null; updated_at: string };

export const ACTIVE_PHASES: GoalPhase[] = ["working", "judging", "continue", "waiting"];
export const START_TEXT = "Begin working on the goal.";
export const CONTINUE_TEXT = "Continue working toward the goal.";

const path = (conversationId: string) => `/api/conversations/${encodeURIComponent(conversationId)}/goal`;

export const goalApi = {
  get: async (conversationId: string) => (await apiJson<{ goal: Goal | null }>(path(conversationId))).goal,
  set: (conversationId: string, text: string, skills?: string[]) =>
    apiJson<{ goal: Goal }>(path(conversationId), { method: "PUT", json: { text, ...(skills?.length ? { skills } : {}) } }),
  clear: (conversationId: string) => apiJson<{ removed: boolean }>(path(conversationId), { method: "DELETE" }),
};
