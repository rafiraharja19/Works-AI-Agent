import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { researchLabels } from "@/lib/research/labels";
import { isResearchTerminal, researchElapsed } from "@/lib/research/types";
import type { ResearchState } from "@/lib/research/controller";
import { LinkFavicon } from "./inline-link";

export function ChatResearchProgress({
  state,
  onCancel,
  onRetry,
}: {
  state: ResearchState;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const { lang } = useI18n(),
    labels = researchLabels(lang);
  const { job, error } = state;
  const running = Boolean(job && !isResearchTerminal(job));
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  if (!state.available || (!job && !error && !state.busy)) return null;
  const errorText = error === "cancel" ? labels.cancelError : error ? labels[error] : null;
  return (
    <section
      aria-label={labels.title}
      className="my-4 min-w-0 rounded-xl border border-border bg-card p-4 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{labels.title}</h2>
        {job && !isResearchTerminal(job) && (
          <button
            type="button"
            onClick={onCancel}
            disabled={job.cancelRequested}
            className="min-h-11 rounded-lg border border-border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
          >
            {job.cancelRequested ? labels.cancelling : labels.cancel}
          </button>
        )}
      </div>
      {(job || !error) && (
        <p role="status" aria-live="polite" className="mt-2">
          {job ? labels.stages[job.status] : labels.checking}
        </p>
      )}
      {job && (
        <>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>
              {job.completed}/{job.total} {labels.steps}
            </span>
            <span>
              {labels.elapsed}: {researchElapsed(job, now)}
            </span>
            {state.connection === "polling" && <span>{labels.polling}</span>}
          </div>
          <progress
            className="mt-2 h-2 w-full accent-accent"
            max={job.total}
            value={job.completed}
            aria-label={labels.steps}
          />
          {job.questions.length > 0 && (
            <details className="mt-3">
              <summary className="min-h-11 cursor-pointer py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                {labels.questions} ({job.questions.filter((q) => q.state === "done").length}/
                {job.questions.length})
              </summary>
              <ul className="space-y-2">
                {job.questions.map((q) => (
                  <li key={q.id} className="break-words">
                    <span className="mr-2 text-xs text-muted-foreground">{labels[q.state]}</span>
                    {q.text}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {job.sources.length > 0 && (
            <details className="mt-2">
              <summary className="min-h-11 cursor-pointer py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
                {labels.sources} ({job.sources.length})
              </summary>
              <p className="mb-2 text-xs text-muted-foreground">{labels.sourceHint}</p>
              <ul className="space-y-1">
                {job.sources.map((source) => (
                  <li key={source.url}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-11 items-center gap-2 rounded-lg p-2 underline underline-offset-2 transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    >
                      <LinkFavicon domain={source.domain} />
                      <span className="min-w-0 break-words">
                        {source.title}
                        <span className="block text-xs text-muted-foreground">{source.domain}</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {job.status === "done" && job.partial && (
            <p className="mt-2 text-xs text-muted-foreground">{labels.partialHint}</p>
          )}
          {job.status === "done" && state.resultVisible === false && (
            <p className="mt-2">{labels.offPath}</p>
          )}
        </>
      )}
      {errorText && (
        <div role="alert" className="mt-3">
          <p>{errorText}</p>
          {error !== "connection" && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-2 min-h-11 rounded-lg border border-border px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {labels.retry}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
