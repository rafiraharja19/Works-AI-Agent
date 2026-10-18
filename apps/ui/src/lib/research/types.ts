export const RESEARCH_STAGES = [
  "queued",
  "planning",
  "searching",
  "reading",
  "noting",
  "reconciling",
  "synthesizing",
  "quality",
  "persisting",
  "done",
  "failed",
  "cancelled",
] as const;
export type ResearchStatus = (typeof RESEARCH_STAGES)[number];
export type ResearchJob = {
  id: string;
  conversationId: string;
  requestMessageId: string | null;
  query: string;
  status: ResearchStatus;
  completed: number;
  total: number;
  cancelRequested: boolean;
  resultMessageId: string | null;
  createdAt: string | null;
  completedAt: string | null;
  questions: Array<{ id: string; text: string; state: "waiting" | "working" | "done" | "partial" }>;
  sources: Array<{ url: string; title: string; domain: string }>;
  partial: boolean;
};
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown, max = 500) => (typeof value === "string" ? value.slice(0, max) : "");
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
export const isResearchTerminal = (job: ResearchJob) =>
  ["done", "failed", "cancelled"].includes(job.status);

/** Never render backend HTML/excerpts/errors; checkpoint projections are untrusted. */
export function parseResearchJob(raw: unknown): ResearchJob {
  const value = object(raw);
  const id = text(value.id, 200),
    conversationId = text(value.conversation_id, 200);
  if (!id || !conversationId || !RESEARCH_STAGES.includes(value.status as ResearchStatus))
    throw new Error("Invalid research status");
  const progress = object(value.progress),
    material = object(object(value.checkpoint).material);
  const notes = object(material.notes);
  const sources = new Map<string, ResearchJob["sources"][number]>();
  for (const item of [...array(material.read_sources), ...array(material.search_candidates)].slice(
    0,
    100,
  )) {
    const source = object(item);
    try {
      const url = new URL(text(source.url, 4000));
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) continue;
      url.hash = "";
      if (!sources.has(url.href))
        sources.set(url.href, {
          url: url.href,
          title: text(source.title) || url.hostname,
          domain: url.hostname,
        });
    } catch {
      /* Invalid URLs are omitted, never become clickable. */
    }
  }
  const questions = array(object(material.plan).subquestions)
    .slice(0, 12)
    .map((item) => {
      const question = object(item),
        id = text(question.id, 200),
        note = object(notes[id]);
      const state: ResearchJob["questions"][number]["state"] =
        note.state === "completed"
          ? "done"
          : ["done", "failed", "cancelled"].includes(String(value.status))
            ? "partial"
            : note.state === "reserved"
              ? "working"
              : note.reason
                ? "partial"
                : "waiting";
      return { id, text: text(question.question, 1000), state };
    })
    .filter((question) => question.id && question.text);
  return {
    id,
    conversationId,
    requestMessageId: text(value.request_message_id, 200) || null,
    query: text(value.query, 20_000),
    status: value.status as ResearchStatus,
    completed: Math.min(8, Math.max(0, Math.floor(Number(progress.completed) || 0))),
    total: 8,
    cancelRequested: value.cancel_requested === true,
    resultMessageId: text(value.result_message_id, 200) || null,
    createdAt: text(value.created_at, 100) || null,
    completedAt: text(value.completed_at, 100) || null,
    questions,
    sources: [...sources.values()].slice(0, 30),
    partial:
      array(material.partial_reasons).length > 0 ||
      object(material.quality).passed === false ||
      questions.some((q) => q.state === "partial"),
  };
}

export function researchElapsed(job: ResearchJob, now: number): string {
  const start = Date.parse(job.createdAt ?? "");
  const end = isResearchTerminal(job) ? Date.parse(job.completedAt ?? "") : now;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "—";
  const seconds = Math.max(0, Math.floor((end - start) / 1000));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
