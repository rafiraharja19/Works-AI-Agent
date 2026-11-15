import type { WorkflowStep } from "@/lib/workflows-api";

/** Langkah di editor: `key` hanya untuk React/urutan; `id` dipakai referensi `{{steps.<id>.output}}`. */
export type StepDraft = { key: string; id: string; type: "agent" | "approval"; text: string };

// Batas yang sama dengan backend (`workflows.py`): MAX_STEPS, ID_PATTERN, MAX_INSTRUCTION.
export const MAX_STEPS = 20;
export const MAX_STEP_TEXT = 4000;
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

let counter = 0;
const nextKey = () => `s${++counter}`;

export function toDrafts(steps: WorkflowStep[]): StepDraft[] {
  return steps.map((step) => ({ key: nextKey(), id: step.id, type: step.type, text: (step.type === "agent" ? step.instruction : step.message) ?? "" }));
}

/** Langkah kosong baru dengan id `step-N` yang belum dipakai. */
export function newDraft(existing: StepDraft[]): StepDraft {
  const used = new Set(existing.map((step) => step.id));
  let n = existing.length + 1;
  while (used.has(`step-${n}`)) n += 1;
  return { key: nextKey(), id: `step-${n}`, type: "agent", text: "" };
}

export function fromDrafts(drafts: StepDraft[]): WorkflowStep[] {
  return drafts.map((step) => (step.type === "agent" ? { id: step.id, type: "agent", instruction: step.text.trim() } : { id: step.id, type: "approval", message: step.text.trim() }));
}

/** Pesan galat pertama (bahasa Inggris, untuk pengguna) atau null bila langkah siap disimpan; server tetap memeriksa ulang. */
export function validateDrafts(drafts: StepDraft[]): string | null {
  if (drafts.length === 0) return "Add at least one step.";
  const seen = new Set<string>();
  for (const [index, step] of drafts.entries()) {
    const label = `Step ${index + 1}`;
    if (!ID_PATTERN.test(step.id)) return `${label}: use an id of lowercase letters, digits, - or _ (up to 32).`;
    if (seen.has(step.id)) return `${label}: the id ${step.id} is used twice.`;
    seen.add(step.id);
    if (!step.text.trim()) return `${label}: ${step.type === "agent" ? "write an instruction" : "write the question to ask you"}.`;
    if (step.text.length > MAX_STEP_TEXT) return `${label}: keep it under ${MAX_STEP_TEXT} characters.`;
  }
  return null;
}
