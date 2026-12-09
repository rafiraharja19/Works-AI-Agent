import { useEffect, useRef, useState } from "react";
import { Loader2, Play, RotateCcw, Square, X } from "lucide-react";
import { ToolbarButton } from "@/components/toolbar-button";
import { CodeView } from "@/components/code-view";
import { CODE_HEADER_BG } from "@/lib/code-surface";
import type { RunEvent, RunHandle, RunResult, RunStage } from "@/lib/python-runner";

const MAX_OUTPUT_CHARS = 200_000;

type Chunk = { kind: "stdout" | "stderr"; text: string };

/**
 * Phase 208: panel output "Jalankan" di bawah code block Python. Kode berjalan di browser pengguna lewat Pyodide
 * (src/lib/python-runner.ts, sandbox tanpa origin). Output diberi label "Output aktual" supaya tidak tertukar dengan
 * contoh output dari AI. Kode yang memakai input() meminta baris masukan dulu sebelum dijalankan.
 */
/** Gabungkan potongan berurutan dengan jenis sama supaya satu CodeView per aliran. */
function groupChunks(chunks: { kind: string; text: string }[]) {
  const out: { kind: string; text: string }[] = [];
  for (const c of chunks) {
    const last = out[out.length - 1];
    if (last && last.kind === c.kind) last.text += c.text;
    else out.push({ kind: c.kind, text: c.text });
  }
  return out;
}

export function CodeRunPanel({
  code,
  runKey,
  onClose,
}: {
  code: string;
  /** Berubah = jalankan ulang. */
  runKey: number;
  onClose: () => void;
}) {
  const needsInput = /\binput\s*\(/.test(code);
  const [stdinText, setStdinText] = useState("");
  const [started, setStarted] = useState(!needsInput);
  const [stage, setStage] = useState<RunStage | null>(null);
  const [stageDetail, setStageDetail] = useState<string | undefined>(undefined);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [images, setImages] = useState<string[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const handleRef = useRef<RunHandle | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!started) return;
    let cancelled = false;
    setChunks([]);
    setImages([]);
    setResult(null);
    setStage("loading");
    let total = 0;
    const onEvent = (event: RunEvent) => {
      if (cancelled) return;
      if (event.type === "status") {
        setStage(event.stage);
        setStageDetail(event.detail);
      } else if (event.type === "image") setImages((list) => [...list, event.dataUrl]);
      else if (total < MAX_OUTPUT_CHARS) {
        const text = event.text.slice(0, MAX_OUTPUT_CHARS - total);
        total += text.length;
        setChunks((list) => {
          const last = list[list.length - 1];
          if (last && last.kind === event.type)
            return [...list.slice(0, -1), { kind: last.kind, text: last.text + text }];
          return [...list, { kind: event.type, text }];
        });
      }
    };
    void import("@/lib/python-runner").then(({ runPython }) => {
      if (cancelled) return;
      const stdin = needsInput ? stdinText.replace(/\r\n/g, "\n").split("\n") : [];
      const handle = runPython(code, onEvent, { stdin });
      handleRef.current = handle;
      void handle.result.then((value) => {
        if (!cancelled) {
          setResult(value);
          setStage(null);
        }
      });
    });
    return () => {
      cancelled = true;
      handleRef.current?.stop();
      handleRef.current = null;
    };
    // stdinText sengaja tidak menjadi dependensi: perubahan teks tidak menjalankan ulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, runKey, attempt, code, needsInput]);

  const running = started && !result;
  const statusText = !started
    ? ""
    : stage === "loading"
      ? "Loading Python (once, about 10 seconds)…"
      : stage === "packages"
        ? stageDetail === "matplotlib"
          ? "Preparing matplotlib (once, can take up to ~20 seconds)…"
          : "Loading packages…"
        : stage === "running"
          ? "Running…"
          : result?.bootFailed
            ? "Python failed to load. Check your internet connection and try again."
            : result?.timedOut
              ? "Stopped: took longer than 30 seconds"
              : result?.stopped
                ? "Stopped"
                : result?.ok
                  ? `Finished in ${String(result.durationMs)} ms`
                  : result
                    ? "Finished with an error"
                    : "";
  const empty = result && !result.bootFailed && chunks.length === 0 && images.length === 0;

  return (
    <section
      className="border-t border-border text-[var(--code-fg)]"
      aria-label="Actual output — run in your browser"
      data-code-run={result ? (result.ok ? "ok" : "failed") : running ? "running" : "idle"}
    >
      <div
        className="flex min-h-9 flex-wrap items-center justify-between gap-2 px-3 py-1 text-footnote"
        style={{ background: CODE_HEADER_BG }}
      >
        <span className="flex min-w-0 items-center gap-1.5 font-semibold">
          {running ? (
            <Loader2 className="icon-sm shrink-0 animate-spin" aria-hidden />
          ) : (
            <Play className="icon-sm shrink-0" aria-hidden />
          )}
          <span className="truncate">Actual output — run in your browser</span>
        </span>
        <span className="flex items-center gap-1">
          {running ? (
            <ToolbarButton
              type="button"
              label="Stop"
              onClick={() => handleRef.current?.stop()}
            >
              <Square aria-hidden />
              <span>Stop</span>
            </ToolbarButton>
          ) : started ? (
            <ToolbarButton type="button" label="Run again" onClick={() => setAttempt((n) => n + 1)}>
              <RotateCcw aria-hidden />
              <span>Run again</span>
            </ToolbarButton>
          ) : null}
          <ToolbarButton
            type="button"
            onClick={onClose}
            label="Close output"
          >
            <X aria-hidden />
          </ToolbarButton>
        </span>
      </div>
      {!started && (
        <div className="space-y-2 bg-[var(--code-bg)] p-3 text-footnote">
          <label className="block font-semibold" htmlFor={`stdin-${runKey}`}>
            Input for input() — one line per input()
          </label>
          <textarea
            id={`stdin-${runKey}`}
            value={stdinText}
            onChange={(event) => setStdinText(event.target.value)}
            rows={3}
            className="w-full rounded-md border border-[var(--code-fg)]/25 bg-transparent p-2 font-code text-[var(--code-fg)] "
          />
          <ToolbarButton
            type="button"
            label="Run with this input"
            className="border border-[var(--code-fg)]/25"
            onClick={() => setStarted(true)}
          >
            <Play aria-hidden />
            <span>Run with this input</span>
          </ToolbarButton>
        </div>
      )}
      {started && (
        <div className="bg-[var(--code-bg)]">
          <p role="status" aria-live="polite" className="px-3 pt-2 text-footnote opacity-80">
            {statusText}
          </p>
          {(chunks.length > 0 || empty) && (
            <div className="max-h-80 overflow-auto">
              {empty ? (
                <CodeView code="(no output)" wrap variant="compact" label="Actual output — run in your browser" />
              ) : (
                groupChunks(chunks).map((group, index) => (
                  <div key={index} data-code-run-stderr={group.kind === "stderr" ? "true" : undefined}>
                    <CodeView
                      code={group.text.replace(/\n$/, "")}
                      wrap
                      variant="compact"
                      foreground={group.kind === "stderr" ? "var(--status-danger)" : undefined}
                      label="Actual output — run in your browser"
                    />
                  </div>
                ))
              )}
            </div>
          )}
          {images.length > 0 && (
            <div className="flex flex-wrap gap-2 px-3 pb-3">
              {images.map((src, index) => (
                <img
                  key={index}
                  src={src}
                  alt={`Figure ${String(index + 1)} from matplotlib`}
                  className="max-h-96 max-w-full rounded-md bg-paper"
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
