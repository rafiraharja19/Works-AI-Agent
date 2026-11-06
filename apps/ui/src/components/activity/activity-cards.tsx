import { useState } from "react";
import { ChatDiffView } from "@/components/chat-diff-view";
import { UnstyledButton } from "@/components/ui/unstyled";
import { apiJson } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { ToolActivityItem } from "@/lib/activity/model";

const PREVIEW_LINES = 12;
/** Kartu galat (G4a-2): mockup hanya menampilkan 4 baris awal, sisanya lewat "Show all N lines". */
const ERROR_PREVIEW_LINES = 4;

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
    <div className="space-y-1.5">
      {shown ? <Mono>{shown}</Mono> : null}
      <div className="flex flex-wrap items-center gap-3 activity-detail-text text-muted-foreground">
        {canExpand ? (
          <UnstyledButton type="button" onClick={() => void showAll()} className="cursor-pointer text-accent-link hover:underline">
            {state === "loading" ? t("act.loadingOutput") : t("act.showAll", { n: Math.max(total, lines.length) })}
          </UnstyledButton>
        ) : null}
        {state === "gone" ? <span>{t("act.outputUnavailable")}</span> : null}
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
    <div className="space-y-1.5">
      {preview ? <Mono>{preview}</Mono> : null}
    </div>
  );
}

function McpCard({ item }: { item: ToolActivityItem }) {
  return (
    <div className="space-y-1.5">
      {item.input_summary ? <Mono>{item.input_summary}</Mono> : null}
      {item.result_preview ? <p className="break-words activity-detail-text text-foreground">{item.result_preview}</p> : null}
    </div>
  );
}

function GenericToolCard({ item }: { item: ToolActivityItem }) {
  return (
    <div className="space-y-1.5">
      {item.result_preview ? <Mono>{item.result_preview}</Mono> : null}
    </div>
  );
}

/** Ada isi yang bisa dilipat di bawah kepala kartu? (kartu tanpa isi tidak punya tombol lipat) */
export function hasCardBody(item: ToolActivityItem): boolean {
  const preview = (item.result_preview ?? "").trim();
  if (item.status === "cancelled") return true;
  switch (item.kind) {
    case "shell":
      return Boolean(preview) || Boolean(item.shell_output_id);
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
  const { t } = useI18n();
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
      {item.status === "cancelled" ? <p className="mb-1 activity-detail-text text-muted-foreground">{t("act.cancelled")}</p> : null}
      {body}
    </>
  );
}
