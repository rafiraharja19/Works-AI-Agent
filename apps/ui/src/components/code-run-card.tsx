import "@xterm/xterm/css/xterm.css";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { useCallback, useEffect, useRef, useState } from "react";
import { CodeView } from "@/components/code-view";
import { Button } from "@/components/ui/button";
import { apiJson, type RunLanguage, type RunPrepared } from "@/lib/api";
import { useChatStore } from "@/lib/chat-store";
import { createFlowControl } from "@/lib/terminal/flow";
import { RUN_LANGUAGE_LABELS } from "@/lib/terminal/run-code";
import { applyAppearance, PTY_LIMIT_MESSAGE } from "@/lib/terminal/session";

type Phase =
  | { kind: "preparing" }
  | { kind: "ask"; prepared: RunPrepared }
  | { kind: "running" }
  | { kind: "exited"; exitCode: number | null; stopped?: boolean }
  | { kind: "denied" }
  | { kind: "error"; message: string };

const PASTE_SLICE = 16 * 1024;
const GENERIC_ERROR = "Could not run this code.";

async function workFolder(conversationId: string | null | undefined): Promise<string | null> {
  if (!conversationId) return null;
  try {
    const result = await apiJson<{ work_folder: string | null }>(`/api/conversations/${encodeURIComponent(conversationId)}/work-folder`);
    return result.work_folder ?? null;
  } catch {
    return null; // proses utama memakai folder sementara per run
  }
}

function errorText(cause: unknown): string {
  const raw = String((cause as Error)?.message ?? "");
  if (/terlalu banyak terminal/.test(raw)) return PTY_LIMIT_MESSAGE;
  if (/interpreter/i.test(raw) && /tidak/i.test(raw)) return "The interpreter for this language is not installed.";
  return GENERIC_ERROR;
}

/**
 * Kartu izin Run code block (34.11). Dua langkah: `runPrepare` (tanpa efek) -> kartu "Run <file> with <interpreter>?" ->
 * Allow/Always allow memanggil `runStart`; Deny memanggil `runDeny` dan tidak menjalankan apa pun. Setelah Allow, terminal
 * xterm tampil di dalam kartu; mengetik menjawab `input()`. Tidak ada kill otomatis: hanya tombol Stop.
 */
export function CodeRunCard({ language, code, runKey, onClose }: { language: RunLanguage; code: string; runKey: number; onClose: () => void }) {
  const conversationId = useChatStore().conversationId;
  const conversationRef = useRef(conversationId);
  conversationRef.current = conversationId;
  const [again, setAgain] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: "preparing" });
  const hostRef = useRef<HTMLDivElement>(null);
  const ptyRef = useRef<string | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const tokenRef = useRef<string | null>(null);
  const bridge = typeof window === "undefined" ? undefined : window.works?.desktop?.terminal;

  const teardown = useCallback(() => {
    cleanupRef.current?.();
    cleanupRef.current = null;
    const id = ptyRef.current;
    ptyRef.current = null;
    if (id) void bridge?.kill(id).catch(() => false);
    termRef.current?.dispose();
    termRef.current = null;
  }, [bridge]);

  const start = useCallback(
    async (prepared: RunPrepared, decision: "allow" | "always" | "preapproved") => {
      if (!bridge) return;
      tokenRef.current = null;
      setPhase({ kind: "running" });
      const cwd = await workFolder(conversationRef.current);
      const host = hostRef.current;
      if (!host) return;
      const term = new Terminal({ scrollback: 5000, cursorBlink: true, allowProposedApi: false });
      const fit = new FitAddon();
      term.loadAddon(fit);
      applyAppearance(term);
      term.open(host);
      termRef.current = term;
      try {
        fit.fit();
      } catch {
        /* wadah belum punya ukuran */
      }
      const flow = createFlowControl((paused) => void (ptyRef.current && bridge.flow(ptyRef.current, paused).catch(() => false)));
      // Data bisa tiba sebelum `runStart` selesai: simpan dulu per id, lalu putar ulang untuk id kita.
      const early: { id: string; data: string }[] = [];
      let exitEarly: { id: string; code: number | null } | null = null;
      const write = (data: string) => term.write(data, flow.track(data.length));
      const offData = bridge.onData((id, data) => {
        if (ptyRef.current === null) early.push({ id, data });
        else if (id === ptyRef.current) write(data);
      });
      const offExit = bridge.onExit((id, exitCode) => {
        if (ptyRef.current === null) exitEarly = { id, code: exitCode };
        else if (id === ptyRef.current) setPhase({ kind: "exited", exitCode });
      });
      const input = term.onData((data) => {
        const id = ptyRef.current;
        if (!id) return;
        for (let i = 0; i < data.length; i += PASTE_SLICE) void bridge.write(id, data.slice(i, i + PASTE_SLICE)).catch(() => false);
      });
      const resize = term.onResize(({ cols, rows }) => {
        if (ptyRef.current) void bridge.resize(ptyRef.current, Math.min(Math.max(cols, 2), 500), Math.min(Math.max(rows, 1), 200)).catch(() => false);
      });
      const observer = new ResizeObserver(() => {
        try {
          fit.fit();
        } catch {
          /* ignore */
        }
      });
      observer.observe(host);
      cleanupRef.current = () => {
        offData();
        offExit();
        input.dispose();
        resize.dispose();
        observer.disconnect();
      };
      try {
        const { id } = await bridge.runStart({ token: prepared.token, decision, cwd, cols: Math.max(term.cols, 2), rows: Math.max(term.rows, 1) });
        ptyRef.current = id;
        for (const item of early) if (item.id === id) write(item.data);
        if (exitEarly && (exitEarly as { id: string }).id === id) setPhase({ kind: "exited", exitCode: (exitEarly as { code: number | null }).code });
        term.focus();
      } catch (cause) {
        cleanupRef.current?.();
        cleanupRef.current = null;
        term.dispose();
        termRef.current = null;
        setPhase({ kind: "error", message: errorText(cause) });
      }
    },
    [bridge],
  );

  // Siapkan (tanpa efek samping) setiap kali runKey berubah; bersihkan PTY dan token saat ditutup.
  useEffect(() => {
    let cancelled = false;
    setPhase({ kind: "preparing" });
    void (async () => {
      if (!bridge) return setPhase({ kind: "error", message: "Running code is available in the desktop app only." });
      try {
        const prepared = await bridge.runPrepare({ language, code, conversation: conversationRef.current ?? "" });
        if (cancelled) {
          void bridge.runDeny(prepared.token).catch(() => false);
          return;
        }
        tokenRef.current = prepared.token;
        if (prepared.preapproved) await start(prepared, "preapproved");
        else setPhase({ kind: "ask", prepared });
      } catch {
        if (!cancelled) setPhase({ kind: "error", message: GENERIC_ERROR });
      }
    })();
    return () => {
      cancelled = true;
      if (tokenRef.current) void bridge?.runDeny(tokenRef.current).catch(() => false);
      tokenRef.current = null;
      teardown();
    };
  }, [bridge, code, language, runKey, again, start, teardown]);

  const deny = (prepared: RunPrepared) => {
    tokenRef.current = null;
    void bridge?.runDeny(prepared.token).catch(() => false);
    setPhase({ kind: "denied" });
  };
  const stop = () => {
    const id = ptyRef.current;
    if (!id) return;
    ptyRef.current = null; // kill dari proses utama tidak mengirim terminal:exit
    void bridge?.kill(id).catch(() => false);
    setPhase({ kind: "exited", exitCode: null, stopped: true });
  };

  const running = phase.kind === "running";
  const ended = phase.kind === "exited";
  return (
    <section data-code-run-card={phase.kind} aria-label="Run code" className="border-t border-border bg-surface px-3 py-3 text-body">
      {phase.kind === "preparing" && <p role="status" className="text-footnote text-muted-foreground">Preparing…</p>}
      {phase.kind === "ask" && (
        <div data-code-run-permission="">
          <p role="heading" aria-level={3} className="text-callout font-semibold text-foreground">{`Run ${phase.prepared.fileName} with ${phase.prepared.interpreter}?`}</p>
          <p className="mb-2 mt-1 text-footnote text-muted-foreground">
            {`This runs the ${RUN_LANGUAGE_LABELS[language]} code on your computer with your user permissions. Only allow code you trust.`}
          </p>
          <div className="mb-3 min-w-0">
            <CodeView variant="card" code={code} language={language} maxHeight={128} label="Code to run" />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="secondary" size={32} onClick={() => deny(phase.prepared)}>
              Deny
            </Button>
            <Button type="button" variant="secondary" size={32} onClick={() => void start(phase.prepared, "always")}>
              Always allow
            </Button>
            <Button type="button" variant="primary" size={32} onClick={() => void start(phase.prepared, "allow")}>
              Allow
            </Button>
          </div>
        </div>
      )}
      <div data-code-run-terminal="" hidden={!running && !ended}>
        <div ref={hostRef} aria-label="Run output" className="h-48 min-w-0 overflow-hidden rounded-md border-[0.5px] border-border bg-background p-2" />
        {(running || ended) && (
          <div className="mt-2 flex items-center justify-between gap-2 text-footnote text-muted-foreground">
            <span role="status">{ended ? (phase.stopped ? "Stopped" : `Process exited (code ${phase.exitCode ?? "?"})`) : "Running — type here to answer input()"}</span>
            <div className="flex items-center gap-2">
              {running && (
                <Button type="button" variant="secondary" size={24} onClick={stop}>
                  Stop
                </Button>
              )}
              {ended && (
                <Button type="button" variant="secondary" size={24} onClick={() => setAgain((n) => n + 1)}>
                  Run again
                </Button>
              )}
              <Button type="button" variant="plain" size={24} onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        )}
      </div>
      {phase.kind === "denied" && (
        <div role="status" data-code-run-denied="" className="flex items-center justify-between gap-2 text-footnote text-muted-foreground">
          <span>Denied. Nothing was run.</span>
          <Button type="button" variant="plain" size={24} onClick={onClose}>
            Close
          </Button>
        </div>
      )}
      {phase.kind === "error" && (
        <div role="alert" className="flex items-center justify-between gap-2 text-footnote text-destructive-text">
          <span>{phase.message}</span>
          <Button type="button" variant="plain" size={24} onClick={onClose}>
            Close
          </Button>
        </div>
      )}
    </section>
  );
}
