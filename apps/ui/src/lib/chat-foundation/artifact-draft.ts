export const MAX_ARTIFACT_PROMPT_LENGTH = 4000;
export const ARTIFACT_PROMPT_INTERVAL_MS = 2000;

export function acceptArtifactPrompt(options: {
  text: unknown;
  interacted: boolean;
  active: boolean;
  now: number;
  lastAccepted: number | null;
}): string | null {
  if (!options.interacted || !options.active || typeof options.text !== "string") return null;
  if (
    options.lastAccepted !== null &&
    options.now - options.lastAccepted < ARTIFACT_PROMPT_INTERVAL_MS
  )
    return null;
  const text = options.text.trim().slice(0, MAX_ARTIFACT_PROMPT_LENGTH);
  return text || null;
}

export type ArtifactDraft = { text: string; scope: string };
const listeners = new Set<(draft: ArtifactDraft) => void>();
const acceptedAt = new WeakMap<object, number>();

export function claimArtifactPrompt(
  artifact: object,
  options: Omit<Parameters<typeof acceptArtifactPrompt>[0], "lastAccepted">,
): string | null {
  const text = acceptArtifactPrompt({ ...options, lastAccepted: acceptedAt.get(artifact) ?? null });
  if (text !== null) acceptedAt.set(artifact, options.now);
  return text;
}

/** Kanal hanya untuk draft; modul ini tidak memiliki akses pengiriman chat. */
export function publishArtifactDraft(draft: ArtifactDraft): void {
  for (const listener of listeners) listener(draft);
}

export function subscribeArtifactDraft(listener: (draft: ArtifactDraft) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function artifactDraftAction(draft: string): "insert" | "confirm" {
  return draft.length === 0 ? "insert" : "confirm";
}
