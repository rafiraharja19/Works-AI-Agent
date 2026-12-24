import { useEffect, useId, useRef, useState } from "react";
import { AppWindow, Brain, Check, ChevronRight, Copy, FilePlus, FileText, Globe, Loader2, Pencil, Plug, Search, SlidersHorizontal, Square, Terminal, Wrench, X, type LucideIcon } from "lucide-react";
import { ActivityCardBody, hasCardBody } from "@/components/activity/activity-cards";
import { CompactActivity } from "@/components/activity/activity-compact";
import { UnstyledButton } from "@/components/ui/unstyled";
import { notify } from "@/lib/notify";
import { useToolActivityView } from "@/lib/tool-activity-view";
import { currentActivityCommand, subscribeActivityCommand } from "@/lib/activity-collapse";
import { failureText, refusalText, groupLabelParts, listedCount, mcpTitle, withoutRepeatedRefusal } from "@/lib/activity/label";
import { AUTO_CLOSE_MS, collapseRepeats, formatStepDuration, keepsOpen, recalledCount, summarizeGroup, type ToolActivityItem, type ToolKind } from "@/lib/activity/model";

const ICONS: Record<ToolKind, LucideIcon> = {
  shell: Terminal,
  read: FileText,
  edit: Pencil,
  write: FilePlus,
  search: Search,
  fetch: Globe,
  mcp: Plug,
  browser: AppWindow,
  memory: Brain,
  preference: SlidersHorizontal,
  other: Wrench,
  steer: Wrench,
};

const KIND_ORDER: ToolKind[] = ["shell", "read", "edit", "write", "search", "fetch", "mcp", "browser", "memory", "preference", "other"];

/** Milidetik berjalan sejak komponen melihat item pertama kali (frame tidak membawa waktu mulai). */
function useElapsed(active: boolean): number {
  const startedAt = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setElapsed(Date.now() - startedAt.current), 500);
    return () => window.clearInterval(id);
  }, [active]);
  return elapsed;
}

/** Collapse all / Expand all dari menu ⋯ (N14b-28): menyetel pilihan manual; komponen yang dipasang sesudah perintah tidak terpengaruh. */
export function useActivityCommand(apply: (open: boolean) => void): void {
  const latest = useRef(apply);
  latest.current = apply;
  useEffect(() => subscribeActivityCommand(() => latest.current(currentActivityCommand() === "expand")), []);
}

/** Kartu melipat bawaan per jenis: perintah dan baca berkas tertutup, jenis lain menampilkan rincian (diff, hasil pencarian, input/hasil MCP). */
const restOpen = (item: ToolActivityItem) => item.kind !== "shell" && item.kind !== "read";

/** Buka/tutup isi satu kartu: terbuka selama berjalan atau error; selesai OK kembali ke bawaan jenisnya ±600 ms kemudian; pilihan pengguna menang. */
function useRowOpen(item: ToolActivityItem, closed = false): [boolean, () => void] {
  const keeps = !closed && keepsOpen(item);
  const rest = !closed && restOpen(item);
  const [held, setHeld] = useState(keeps || rest);
  const [manual, setManual] = useState<boolean | null>(null);
  useActivityCommand(setManual);
  useEffect(() => {
    if (keeps) {
      setHeld(true);
      return;
    }
    const id = window.setTimeout(() => setHeld(rest), AUTO_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [keeps, rest]);
  const open = manual ?? held;
  return [open, () => setManual(!open)];
}

/** Teks yang disalin kepala kartu (mockup G4a-2): perintah untuk shell, diff untuk edit/write, jalur untuk baca, selain itu hasil (atau target). */
function copyText(item: ToolActivityItem): string {
  const target = item.target ?? item.summary;
  if (item.kind === "shell" || item.kind === "read") return target;
  return (item.result_preview ?? "").trim() || target;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      notify.error("Could not copy the text.");
    }
  };
  return (
    <UnstyledButton type="button" onClick={() => void copy()} aria-label={copied ? "Copied" : "Copy"} data-activity-copy="" className="mr-2 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-surface-2/60 hover:text-foreground">
      {copied ? <Check className="icon-sm" aria-hidden /> : <Copy className="icon-sm" aria-hidden />}
    </UnstyledButton>
  );
}

function RowTitle({ item, summary }: { item: ToolActivityItem; summary: string }) {
  const target = item.target ?? item.summary;
  const accent = "font-mono text-accent-link";
  return (
    <span data-activity-summary="" className="min-w-0 truncate">
      {item.kind === "shell" ? (
        <span className={`font-mono ${item.status === "cancelled" ? "" : "text-foreground"}`}>$ {target}</span>
      ) : item.name === "list_dir" ? (
        <>
          Listed <span className={accent}>{target}</span>
          {listedCount(item) ? ` · ${listedCount(item) === 1 ? `${listedCount(item) ?? 0} item` : `${listedCount(item) ?? 0} items`}` : ""}
        </>
      ) : item.kind === "read" ? (
        <>
          Read <span className={accent}>{target}</span>
        </>
      ) : item.kind === "edit" || item.kind === "write" ? (
        <>
          <span className={accent}>{target}</span>
        </>
      ) : item.kind === "mcp" ? (
        mcpTitle(item)
      ) : (
        summary
      )}
    </span>
  );
}

/** Satu kartu langsung di bawah grup (G4a): kepala = ikon status, judul, "(×N)", exit/galat, durasi; isi hanya bila ada rincian. */
function ActivityRow({ item, repeat, durationMs, showTitle }: { item: ToolActivityItem; repeat: number; durationMs: number; showTitle: boolean }) {
  // Penolakan sudah dijelaskan satu kalimat: rincian tertutup, dan dibuang bila isinya hanya kalimat yang sama.
  const refusal = refusalText(item);
  const detail = withoutRepeatedRefusal(item, refusal);
  const [open, toggle] = useRowOpen(item, !!refusal);
  const bodyId = useId();
  const hasBody = hasCardBody(detail);
  const running = item.status === "running";
  const failed = item.status === "error";
  const elapsed = useElapsed(running);
  const duration = formatStepDuration(running ? elapsed : durationMs);
  const summary = item.kind === "search" || item.kind === "fetch" ? (item.target ?? item.summary) : item.summary;
  const shellOk = item.kind === "shell" && item.status === "ok";
  const cancelled = item.status === "cancelled";
  const Icon = shellOk ? Check : failed ? X : cancelled ? Square : ICONS[item.kind];
  const failure = failed && !refusal ? failureText(item) : null;
  const cardClass = `my-1.5 ml-5 overflow-hidden bg-background border-hairline ${failed ? "rounded-l-none rounded-r-lg border-l-3! border-l-destructive!" : "rounded-lg"}`;
  if (!showTitle && !refusal) {
    // Satu tool MCP dalam grupnya: judul, status, dan durasi sudah di header grup; kartu hanya memuat rincian.
    return (
      <li data-activity-row={item.kind} data-status={item.status}>
        <div data-activity-card={item.kind} className={cardClass}>
          <div>
            {failure ? <p className="px-3 pt-2 activity-detail-text font-semibold text-destructive-text">{failure}</p> : null}
            {cancelled ? <p className="px-3 pt-2 activity-detail-text text-muted-foreground">Stopped</p> : null}
            <ActivityCardBody item={item} />
          </div>
        </div>
      </li>
    );
  }
  const head = (
    <>
      {running ? <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : <Icon className={`icon-sm shrink-0 ${failed ? "text-destructive-text" : shellOk ? "text-success-text" : ""}`} aria-hidden />}
      <RowTitle item={item} summary={summary} />
      {repeat > 1 ? <span className="shrink-0 activity-detail-text tabular-nums">{`(×${repeat})`}</span> : null}
      <span className="flex-1" />
      {failure ? <span className="shrink-0 font-mono activity-detail-text text-destructive-text">{failure}</span> : null}
      {cancelled ? <span className="shrink-0 activity-detail-text">Stopped</span> : null}
      {duration ? <span className="shrink-0 activity-detail-text tabular-nums">{duration}</span> : null}
    </>
  );
  const headClass = "flex min-w-0 flex-1 items-center gap-2 py-2 pl-3 pr-2 text-left activity-text text-foreground";
  return (
    <li data-activity-row={item.kind} data-status={item.status} className="activity-enter">
      <div data-activity-card={item.kind} className={cardClass}>
        <div className="flex items-center">
          {hasBody ? (
            <UnstyledButton type="button" onClick={toggle} aria-expanded={open} aria-controls={bodyId} className={`${headClass} cursor-pointer hover:text-foreground`}>
              {head}
            </UnstyledButton>
          ) : (
            <div className={headClass}>{head}</div>
          )}
          <CopyButton text={copyText(item)} />
        </div>
        {refusal ? <p data-refusal="" className="px-3 pb-2 activity-detail-text text-destructive-text">{refusal}</p> : null}
        {hasBody && open ? (
          <div id={bodyId} className="border-t border-border">
            <ActivityCardBody item={detail} />
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** Ikon jenis di judul grup (mockup G4a-2): jenis pertama menurut urutan label; satu tool MCP memakai colokan. */
function GroupIcon({ items }: { items: readonly ToolActivityItem[] }) {
  const kind = KIND_ORDER.find((entry) => items.some((item) => item.kind === entry)) ?? "other";
  const Icon = ICONS[kind];
  return <Icon className="icon-sm shrink-0" aria-hidden />;
}

/** Baris sendiri "Recalled 2 memories" (mockup G4b): ikon memori, di posisi grupnya (di atas narasi bila grup di posisi 0), terpisah dari grup tool lain. */
function RecalledRow({ item }: { item: ToolActivityItem }) {
  const running = item.status === "running";
  const n = recalledCount(item);
  const label = running ? "Searching…" : n === 1 ? "Recalled a memory" : n > 1 ? `Recalled ${n} memories` : "Recalled memories";
  const hasBody = Boolean((item.result_preview ?? "").trim());
  const [manual, setManual] = useState<boolean | null>(null);
  useActivityCommand(setManual);
  const open = manual ?? false;
  const bodyId = useId();
  const head = (
    <>
      {hasBody ? <ChevronRight className={`icon-sm shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden /> : <span className="icon-sm shrink-0" aria-hidden />}
      {running ? <Loader2 className="icon-sm shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : <Brain className="icon-sm shrink-0" aria-hidden />}
      <span data-recalled-label="">{label}</span>
    </>
  );
  const headClass = "flex items-center gap-2 rounded-md py-1 text-left activity-text text-muted-foreground";
  return (
    <section aria-label={label} data-recalled-row="" data-status={item.status} className="activity-enter">
      <div className="flex flex-wrap items-center gap-x-1">
        {hasBody ? (
          <UnstyledButton type="button" onClick={() => setManual(!open)} aria-expanded={open} aria-controls={bodyId} className={`${headClass} cursor-pointer hover:text-foreground`}>
            {head}
          </UnstyledButton>
        ) : (
          <div className={headClass}>{head}</div>
        )}
        {item.auto ? <span data-auto-badge="" className="rounded-full border-hairline px-1.5 activity-detail-text">Auto</span> : null}
        {n > 0 ? (
          <UnstyledButton type="button" onClick={() => (window.location.hash = "#/knowledge")} className="cursor-pointer rounded-md px-1 activity-detail-text text-accent-link hover:underline">
            Open Knowledge
          </UnstyledButton>
        ) : null}
      </div>
      {open && hasBody ? (
        <div id={bodyId} className="ml-5 activity-text">
          <ActivityCardBody item={item} />
        </div>
      ) : null}
    </section>
  );
}

/** Pemanggilan memori (`memory_search`) jadi baris sendiri di atas grup; sisanya satu grup tool. */
export function ActivityGroup({ items: all, streaming }: { items: readonly ToolActivityItem[]; streaming: boolean }) {
  // Izin yang menunggu dijawab hanya tampil sebagai kartu izin (mockup G4b), bukan grup "Waiting for your approval…".
  // 26.5: permintaan rahasia yang sudah dijawab cukup baris "Saved as"/"Key not added." (ApprovalRow).
  const items = all.filter((item) => item.status !== "waiting_approval" && !(item.name === "request_secret" && item.approval && !item.error_code));
  const wasCompact = useRef(false);
  if (items.length === 0) return null;
  const recalled = items.filter((item) => item.name === "memory_search");
  const rest = items.filter((item) => item.name !== "memory_search");
  // Baris ringkas hanya selama giliran berjalan; saat selesai grup masuk tanpa animasi agar peralihan tidak berkedip.
  if (streaming) wasCompact.current = true;
  const enter = !wasCompact.current;
  const body = streaming ? <CompactActivity items={rest} /> : <ToolGroup items={rest} streaming={false} enter={enter} />;
  return (
    <>
      {recalled.map((item) => (
        <RecalledRow key={item.id} item={item} />
      ))}
      {rest.length > 0 ? body : null}
    </>
  );
}

/** Satu grup tool call berurutan (K12): header chevron + label kerja + durasi; terbuka selama berjalan, menutup sendiri bila selesai tanpa galat. */
function ToolGroup({ items, streaming, enter = true }: { items: readonly ToolActivityItem[]; streaming: boolean; enter?: boolean }) {
  const summary = summarizeGroup(items);
  const live = summary.status !== "done";
  const [manual, setManual] = useState<boolean | null>(null);
  useActivityCommand(setManual);
  const sticky = live || summary.failed > 0 || summary.cancelled > 0;
  // Setelan Settings › Chat › Tool activity: keadaan awal grup yang sudah selesai tanpa galat (galat dan yang berjalan tetap terbuka).
  const restOpenGroup = useToolActivityView() === "expanded";
  const [held, setHeld] = useState(sticky || restOpenGroup);
  useEffect(() => {
    if (sticky) {
      setHeld(true);
      return;
    }
    const id = window.setTimeout(() => setHeld(restOpenGroup), AUTO_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [sticky, restOpenGroup]);
  const open = manual ?? held;
  const bodyId = useId();
  const elapsed = useElapsed(live && streaming);
  const duration = formatStepDuration(live ? elapsed : summary.durationMs);
  if (items.length === 0) return null;
  const rows = collapseRepeats(items);
  return (
    <section aria-label="Works activity" data-activity-group={summary.status} className={enter ? "activity-enter" : undefined}>
      <UnstyledButton
        type="button"
        onClick={() => setManual(!open)}
        aria-expanded={open}
        aria-controls={bodyId}
        className="flex cursor-pointer items-center gap-2 rounded-md py-1 text-left activity-text text-muted-foreground hover:text-foreground"
      >
        <ChevronRight className={`icon-sm shrink-0 transition-transform duration-(--duration-fast) motion-reduce:transition-none ${open ? "rotate-90" : ""}`} aria-hidden />
        <GroupIcon items={items} />
        <span aria-live="polite">
          {groupLabelParts(items, summary).map((part, index) => (
            <span key={part.text}>
              {index > 0 ? ", " : ""}
              {part.text}
              {part.added || part.removed ? (
                <span className="ml-1.5">
                  <span className="text-success-text">+{part.added ?? 0}</span> <span className="text-destructive-text">−{part.removed ?? 0}</span>
                </span>
              ) : null}
              {part.note ? <span className="font-normal"> · {part.note}</span> : null}
            </span>
          ))}
          {summary.status === "done" && summary.failed > 0 ? <span className="text-destructive-text"> · {`${summary.failed} failed`}</span> : null}
          {summary.status === "done" && summary.cancelled > 0 ? <span> · Stopped</span> : null}
        </span>
        {items.some((entry) => entry.auto) ? <span data-auto-badge="" className="rounded-full border-hairline px-1.5 activity-detail-text">Auto</span> : null}
        {duration ? <span className="font-normal tabular-nums">· {duration}</span> : null}
      </UnstyledButton>
      {open ? (
        <ul id={bodyId}>
          {rows.map(({ item, repeat, durationMs }) => (
            <ActivityRow key={item.id} item={item} repeat={repeat} durationMs={durationMs} showTitle={!(items.length === 1 && item.kind === "mcp")} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
