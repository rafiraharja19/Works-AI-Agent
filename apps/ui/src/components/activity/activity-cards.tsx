import { useState } from "react";
import { ChatDiffView } from "@/components/chat-diff-view";
import { UnstyledButton } from "@/components/ui/unstyled";
import { apiJson } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { ToolActivityItem } from "@/lib/activity/model";

const PREVIEW_LINES = 12;

const looksLikeDiff = (text: string) => /^(---|\+\+\+|@@)/m.test(text) && /^[+-]/m.test(text);

function Mono({ children }: { children: string }) {
  return <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-surface-2/40 px-3 py-2 font-mono activity-detail-text leading-snug text-foreground">{children}</pre>;
}

function ShellCard({ item }: { item: ToolActivityItem }) {
  const { t } = useI18n();
  const preview = (item.result_preview ?? "").replace(/\s+$/, "");
  const lines = preview ? preview.split("\n") : [];
  const [full, setFull] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "gone">("idle");
  const shown = full ?? lines.slice(0, PREVIEW_LINES).join("\n");
  const total = full ? full.split("\n").length : lines.length;
  const canExpand = full === null && (lines.length > PREVIEW_LINES || Boolean(item.shell_output_id));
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
    <div className="space-y-1.5">
      <p className="break-all font-mono activity-detail-text text-foreground">$ {item.target ?? item.summary}</p>
      {shown ? <Mono>{shown}</Mono> : null}
      <div className="flex flex-wrap items-center gap-3 activity-detail-text text-muted-foreground">
        {canExpand ? (
          <UnstyledButton type="button" onClick={() => void showAll()} className="cursor-pointer text-accent-link hover:underline">
            {state === "loading" ? t("act.loadingOutput") : t("act.showAll", { n: Math.max(total, lines.length) })}
          </UnstyledButton>
        ) : null}
        {state === "gone" ? <span>{t("act.outputUnavailable")}</span> : null}
        {typeof item.exit_code === "number" && item.exit_code !== 0 ? <span className="font-mono text-destructive-text">{t("act.exit", { code: item.exit_code })}</span> : null}
      </div>
    </div>
  );
}

function PathCard({ item }: { item: ToolActivityItem }) {
  return <p className="break-all font-mono activity-detail-text text-foreground">{item.target ?? item.summary}</p>;
}

function EditCard({ item }: { item: ToolActivityItem }) {
  const preview = item.result_preview ?? "";
  return (
    <div className="space-y-1.5">
      <p className="break-all font-mono activity-detail-text text-foreground">
        {item.target ?? item.summary}
        {item.stats ? (
          <span className="ml-2 text-muted-foreground">
            +{item.stats.lines_added} −{item.stats.lines_removed}
          </span>
        ) : null}
      </p>
      {preview && looksLikeDiff(preview) ? <ChatDiffView diff={preview} /> : null}
    </div>
  );
}

function SearchCard({ item }: { item: ToolActivityItem }) {
  const preview = (item.result_preview ?? "").split("\n").slice(0, 6).join("\n");
  return (
    <div className="space-y-1.5">
      <p className="break-all activity-detail-text text-foreground">{item.target ?? item.summary}</p>
      {preview ? <Mono>{preview}</Mono> : null}
    </div>
  );
}

function McpCard({ item }: { item: ToolActivityItem }) {
  const { t } = useI18n();
  return (
    <div className="space-y-1.5">
      <p className="break-all activity-detail-text text-foreground">{item.server ? `${item.server} · ${item.name}` : item.name}</p>
      {item.input_summary ? (
        <details className="activity-detail-text text-muted-foreground">
          <summary className="cursor-pointer">{t("act.input")}</summary>
          <Mono>{item.input_summary}</Mono>
        </details>
      ) : null}
      {item.result_preview ? <Mono>{item.result_preview}</Mono> : null}
    </div>
  );
}

function GenericToolCard({ item }: { item: ToolActivityItem }) {
  return (
    <div className="space-y-1.5">
      <p className="break-all activity-detail-text text-foreground">{item.target ?? item.summary}</p>
      {item.result_preview ? <Mono>{item.result_preview}</Mono> : null}
    </div>
  );
}

/** Isi kartu per `kind` (9b); galat memakai tepi kiri merah dan kode galat dari backend. */
export function ActivityCard({ item }: { item: ToolActivityItem }) {
  const { t } = useI18n();
  const body =
    item.kind === "shell" ? (
      <ShellCard item={item} />
    ) : item.kind === "read" ? (
      <PathCard item={item} />
    ) : item.kind === "edit" || item.kind === "write" ? (
      <EditCard item={item} />
    ) : item.kind === "search" || item.kind === "fetch" ? (
      <SearchCard item={item} />
    ) : item.kind === "mcp" ? (
      <McpCard item={item} />
    ) : (
      <GenericToolCard item={item} />
    );
  return (
    <div data-activity-card={item.kind} className={`rounded-md px-3 py-2 ${item.status === "error" ? "border-l-2 border-destructive bg-destructive/5" : "bg-surface-2/20"}`}>
      {item.status === "error" ? <p className="mb-1 activity-detail-text font-semibold text-destructive-text">{t("act.failedWith", { code: item.error_code ?? "error" })}</p> : null}
      {item.status === "cancelled" ? <p className="mb-1 activity-detail-text text-muted-foreground">{t("act.cancelled")}</p> : null}
      {body}
    </div>
  );
}
