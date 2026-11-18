import { useEffect, useRef, useState } from "react";
import { ChatDiffView } from "@/components/chat-diff-view";
import { CodeView } from "@/components/code-view";
import { UnstyledButton } from "@/components/ui/unstyled";
import { Button } from "@/components/ui/button";
import { apiJson } from "@/lib/api";
import { retryToolStep } from "@/lib/chat-store";
import type { ToolActivityItem } from "@/lib/activity/model";

const PREVIEW_LINES = 12;
/** Kartu galat (G4a-2): mockup hanya menampilkan 4 baris awal, sisanya lewat "Show all N lines". */
const ERROR_PREVIEW_LINES = 4;

const looksLikeDiff = (text: string) => /^(---|\+\+\+|@@)/m.test(text) && /^[+-]/m.test(text);

function Mono({ children }: { children: string }) {
  return <CodeView code={children} variant="compact" maxHeight="16rem" fontSize="var(--text-footnote)" />;
}

/** 14c-2: keluaran yang mengalir selagi perintah berjalan; polos (tanpa penyorotan sintaks per potongan) dan mengikuti ujung bawah. */
function LiveOutput({ text }: { text: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text]);
  return (
    <div ref={ref} role="log" data-live-output="" tabIndex={0} aria-label="Command output" className="out thin m-0 max-h-64 overflow-auto whitespace-pre-wrap break-words px-2 py-2" style={{ background: "var(--code-bg)", color: "var(--code-fg)", fontFamily: "var(--font-code)", fontSize: "var(--text-footnote)", lineHeight: 1.6 }}>
      {text}
    </div>
  );
}

function ShellCard({ item }: { item: ToolActivityItem }) {
  return item.status === "running" && item.live_output ? <LiveOutput text={item.live_output.replace(/\s+$/, "")} /> : <ShellResult item={item} />;
}

function ShellResult({ item }: { item: ToolActivityItem }) {
  const preview = (item.result_preview ?? "").replace(/\s+$/, "");
  const lines = preview ? preview.split("\n") : [];
  const [full, setFull] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "gone">("idle");
  const limit = item.status === "error" ? ERROR_PREVIEW_LINES : PREVIEW_LINES;
  const shown = full ?? lines.slice(0, limit).join("\n");
  const total = full ? full.split("\n").length : lines.length;
  const canExpand = full === null && (lines.length > limit || Boolean(item.shell_output_id));
  const showAll = async () => {
    if (!item.shell_output_id) {
      setFull(preview);
      return;
    }
    setState("loading");
    try {
      const body = await apiJson<{ text: string }>(`/api/shell-output/${encodeURIComponent(item.shell_output_id)}`);
      setFull(body.text.replace(/\s+$/, ""));
      setState("idle");
    } catch {
      setState("gone");
    }
  };
  return (
    <div>
      {shown ? <Mono>{shown}</Mono> : null}
      <div className="flex flex-wrap items-center gap-3 bg-surface px-3 pb-2 activity-detail-text text-muted-foreground">
        {canExpand ? (
          <UnstyledButton type="button" onClick={() => void showAll()} className="cursor-pointer text-accent-link hover:underline">
            {state === "loading" ? "Loading output…" : `Show all ${Math.max(total, lines.length)} lines`}
          </UnstyledButton>
        ) : null}
        {state === "gone" ? <span>The full output is no longer available.</span> : null}
      </div>
    </div>
  );
}

function EditCard({ item }: { item: ToolActivityItem }) {
  const preview = item.result_preview ?? "";
  return preview && looksLikeDiff(preview) ? <ChatDiffView diff={preview} /> : null;
}

function SearchCard({ item }: { item: ToolActivityItem }) {
  const preview = (item.result_preview ?? "").split("\n").slice(0, 6).join("\n");
  return (
    <div>
      {preview ? <Mono>{preview}</Mono> : null}
    </div>
  );
}

function McpCard({ item }: { item: ToolActivityItem }) {
  return (
    <div>
      {item.input_summary ? <Mono>{item.input_summary}</Mono> : null}
      {item.result_preview ? <p className="break-words px-3 py-2 activity-text text-foreground">{item.result_preview}</p> : null}
    </div>
  );
}

function GenericToolCard({ item }: { item: ToolActivityItem }) {
  return (
    <div>
      {item.result_preview ? <Mono>{item.result_preview}</Mono> : null}
    </div>
  );
}

/** 14c-5: kaki kartu galat: Retry menjalankan ulang langkah yang sama (izin dievaluasi lagi); catatan bila sudah pernah dijalankan ulang. */
function RetryFooter({ item }: { item: ToolActivityItem }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const canRetry = item.status === "error" && item.retryable === true;
  const retry = async () => {
    setBusy(true);
    setProblem(null);
    setProblem(await retryToolStep(item.id));
    setBusy(false);
  };
  if (!canRetry && !item.retried) return null;
  return (
    <div data-retry-footer="" className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-surface px-3 pb-2 pt-1 activity-detail-text text-muted-foreground">
      {canRetry ? (
        <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void retry()}>
          {busy ? "Retrying…" : "Retry"}
        </Button>
      ) : null}
      {item.retried ? <span>Re-ran this step. The answer above was written before it.</span> : null}
      {problem ? <span role="alert" className="text-destructive-text">{problem}</span> : null}
    </div>
  );
}

/** Ada isi yang bisa dilipat di bawah kepala kartu? (kartu tanpa isi tidak punya tombol lipat) */
export function hasCardBody(item: ToolActivityItem): boolean {
  if ((item.status === "error" && item.retryable) || item.retried) return true;
  const preview = (item.result_preview ?? "").trim();
  switch (item.kind) {
    case "shell":
      return Boolean(preview) || Boolean(item.shell_output_id) || (item.status === "running" && Boolean(item.live_output));
    case "read":
      return false;
    case "edit":
    case "write":
      return Boolean(preview) && looksLikeDiff(preview);
    case "mcp":
      return Boolean(preview) || Boolean(item.input_summary);
    default:
      return Boolean(preview);
  }
}

/** Isi kartu di bawah kepala (9b, G4a): hanya rincian; judul, status, exit, dan durasi ada di kepala kartu. */
export function ActivityCardBody({ item }: { item: ToolActivityItem }) {
  const body =
    item.kind === "shell" ? (
      <ShellCard item={item} />
    ) : item.kind === "read" ? null : item.kind === "edit" || item.kind === "write" ? (
      <EditCard item={item} />
    ) : item.kind === "search" || item.kind === "fetch" ? (
      <SearchCard item={item} />
    ) : item.kind === "mcp" ? (
      <McpCard item={item} />
    ) : (
      <GenericToolCard item={item} />
    );
  return (
    <>
      {body}
      <RetryFooter item={item} />
    </>
  );
}
