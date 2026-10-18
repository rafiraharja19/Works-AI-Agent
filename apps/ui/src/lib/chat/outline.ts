/** Kontrak opsional M4; outline sementara, bukan konten/persistensi jawaban. */
export const OUTLINE_KINDS = [
  "summary",
  "definition",
  "analogy",
  "steps",
  "diagram",
  "example",
  "comparison",
  "table",
  "pitfalls",
  "next_steps",
  "risks",
  "timeline",
  "other",
] as const;
export type ResponseOutline = {
  version: 1;
  sections: Array<{ id: string; title: string; level: 2; kind: (typeof OUTLINE_KINDS)[number] }>;
};

export function sanitizeResponseOutline(raw: unknown): ResponseOutline | undefined {
  if (!raw || typeof raw !== "object") return;
  const frame = raw as Record<string, unknown>;
  if (frame.type !== "response_outline" || frame.version !== 1 || !Array.isArray(frame.sections))
    return;
  if (frame.sections.length === 0 || frame.sections.length > 12) return;
  const sections: ResponseOutline["sections"] = [];
  const ids = new Set<string>();
  for (const value of frame.sections) {
    if (!value || typeof value !== "object") return;
    const section = value as Record<string, unknown>;
    if (
      typeof section.id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(section.id) ||
      ids.has(section.id)
    )
      return;
    if (typeof section.title !== "string" || !section.title.trim() || section.title.length > 200)
      return;
    if (
      section.level !== 2 ||
      !OUTLINE_KINDS.includes(section.kind as (typeof OUTLINE_KINDS)[number])
    )
      return;
    ids.add(section.id);
    sections.push({
      id: section.id,
      title: section.title.trim(),
      level: 2,
      kind: section.kind as (typeof OUTLINE_KINDS)[number],
    });
  }
  return { version: 1, sections };
}

/** Satu gate per run (chat maupun resume), bukan state bersama antarputaran. */
export class ResponseOutlineGate {
  private contentStarted = false;
  private accepted = false;
  receive(frame: { type: string }): ResponseOutline | undefined {
    if (
      [
        "token",
        "segment_start",
        "segment_delta",
        "segment_complete",
        "done",
        "error",
        "ask_user_question",
      ].includes(frame.type)
    ) {
      this.contentStarted = true;
    }
    if (this.contentStarted || this.accepted) return;
    const outline = sanitizeResponseOutline(frame);
    if (outline) this.accepted = true;
    return outline;
  }
}

export type OutlineEntry = {
  id: string;
  text: string;
  targetId?: string;
  state: "pending" | "active" | "done";
};
const normalizeTitle = (title: string) =>
  title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/** Cocokkan teks DOM, bukan parser/dugaan semantic; judul berulang memakai heading yang berbeda. */
export function outlineEntries(
  outline: ResponseOutline,
  headings: Array<{ id: string; text: string }>,
): OutlineEntry[] {
  const used = new Set<number>();
  return outline.sections.map((section) => {
    const index = headings.findIndex(
      (heading, i) =>
        !used.has(i) && normalizeTitle(heading.text) === normalizeTitle(section.title),
    );
    if (index < 0) return { id: section.id, text: section.title, state: "pending" };
    used.add(index);
    return {
      id: section.id,
      text: section.title,
      targetId: headings[index].id,
      state: index < headings.length - 1 ? "done" : "active",
    };
  });
}
