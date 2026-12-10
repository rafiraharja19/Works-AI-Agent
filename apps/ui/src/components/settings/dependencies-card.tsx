import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, Copy, ExternalLink, Info, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge, PaneCard } from "@/components/kit";
import { BrandLogo } from "@/components/provider-logo";
import { ApiError } from "@/lib/api";
import { dependenciesApi, type AgentUpdateAll, type AgentVersion, type PromptRuleName, type PromptRulePreview, type PromptRuleVersion } from "@/lib/settings-api";
import { cn } from "@/lib/utils";

/** Kartu Dependencies (31.4b): program luar (Claude Code, Codex, Ollama, LM Studio) dan aturan prompt (Ponytail, Caveman). Mockup: docs/design/mockup-settings-desktop-deps.html. */

const LONG_DIFF = 20; // di atas ini kartu memberi peringatan "baca seluruh diff"; gerbang gulir berlaku untuk diff apa pun yang meluap kotaknya
const RULE_NAME: Record<PromptRuleName, string> = { ponytail: "Ponytail", caveman: "Caveman" };

type Tone = "ok" | "bad" | "warn" | "info";
type Outcome = { tone: Tone; title: string; body?: string; output?: string; retry?: () => void };

const TONE_CLASS: Record<Tone, string> = {
  ok: "bg-status-success-bg text-status-success-text",
  bad: "bg-status-danger-bg text-status-danger-text",
  warn: "bg-status-warning-bg text-status-warning-text",
  info: "bg-status-info-bg text-status-info-text",
};
const TONE_ICON: Record<Tone, typeof Check> = { ok: Check, bad: CircleAlert, warn: TriangleAlert, info: Info };

const AGENT_ERROR: Record<string, string> = {
  update_failed: "The update command failed",
  timeout: "The update took too long and was stopped",
  start_failed: "The update could not be started",
  version_unreadable: "The new version could not be read",
  not_installed: "The program was not found",
  busy: "Another update is running",
};
const RULE_ERROR: Record<string, [string, string]> = {
  format_berubah: ["Can’t apply: upstream changed its file format.", "Works can’t read the new layout yet, so this update is blocked until Works is updated. Nothing was written."],
  license_changed: ["Can’t apply: the upstream license changed.", "Works will not install text under a different license without your review. Read the license upstream first."],
  unsafe_content: ["Blocked by the injection guard.", "The new text contains an instruction Works never installs into a system prompt."],
  too_large: ["Can’t apply: the upstream file is too large.", "Nothing was written."],
  invalid_schema: ["Can’t apply: the upstream file is not in a shape Works accepts.", "Nothing was written."],
  download_failed: ["Couldn’t download the upstream file.", "Nothing was written. Try again in a moment."],
  write_failed: ["Couldn’t save the change.", "Nothing was written."],
  check_failed: ["Couldn’t check the latest version.", "Nothing was written."],
};

function errorCode(error: unknown): string | undefined {
  return error instanceof ApiError ? error.code : undefined;
}
function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : "Something went wrong.";
}

/** Hanya https dan tanpa shell: Electron meneruskan window.open ke browser sistem lewat setWindowOpenHandler (main.mjs). */
export function openDownloadPage(url: string): boolean {
  try {
    if (new URL(url).protocol !== "https:") return false;
  } catch {
    return false;
  }
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}

function Elapsed() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</>;
}

/** Bar INDETERMINATE: backend tidak melaporkan persen, jadi tidak ada angka karangan. Reduced motion: bar penuh statis. */
function Progress({ label, note }: { label: string; note?: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-busy="true" className="mx-3.5 mb-2 ml-11 flex flex-col gap-1 text-footnote">
      <div className="flex items-center justify-between gap-2 text-foreground">
        <span>{label}</span>
        <span className="font-mono text-muted-foreground tabular-nums" aria-hidden="true">
          <Elapsed />
        </span>
      </div>
      <div className="relative h-1 overflow-hidden rounded-full bg-surface-2">
        <i className="absolute inset-y-0 left-0 w-full rounded-full bg-accent opacity-45 motion-safe:left-[-35%] motion-safe:w-[35%] motion-safe:opacity-100 motion-safe:animate-[indeterminate_1.5s_ease-in-out_infinite]" />
      </div>
      {note ? <small className="text-muted-foreground">{note}</small> : null}
    </div>
  );
}

function Notice({ outcome, className, children }: { outcome: Outcome; className?: string; children?: ReactNode }) {
  const Icon = TONE_ICON[outcome.tone];
  return (
    <div role={outcome.tone === "bad" || outcome.tone === "warn" ? "alert" : "status"} className={cn("mx-3.5 mb-2 ml-11 flex items-start gap-2 rounded-control px-2.5 py-1.5 text-footnote", TONE_CLASS[outcome.tone], className)}>
      <Icon aria-hidden="true" className="mt-0.5 icon-sm shrink-0" />
      <div className="min-w-0 flex-1">
        <b className="font-semibold">{outcome.title}</b> {outcome.body}
        {outcome.output ? <code className="mt-1.5 block max-h-20 overflow-auto whitespace-pre-wrap rounded-control bg-surface-2 px-2 py-1.5 font-mono text-footnote text-foreground">{outcome.output}</code> : null}
        {outcome.retry ? (
          <div className="mt-1.5">
            <Button size={24} variant="secondary" onClick={outcome.retry}>
              <RefreshCw aria-hidden="true" className="icon-sm" />
              Retry
            </Button>
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}

function Versions({ installed, latest, show }: { installed: string | null; latest: string | null; show: boolean }) {
  if (!installed) return <span className="font-mono text-footnote text-muted-foreground">Not installed</span>;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-footnote tabular-nums text-muted-foreground">
      <b className="font-medium text-foreground">{installed}</b>
      {show && latest ? (
        <>
          <span aria-hidden="true">→</span>
          <span className="sr-only">updates to</span>
          <b className="font-medium text-foreground">{latest}</b>
        </>
      ) : null}
    </span>
  );
}

function RowShell({ logo, name, sub, versions, status, actions }: { logo: string; name: string; sub?: ReactNode; versions: ReactNode; status: ReactNode; actions: ReactNode }) {
  return (
    <div role="group" aria-label={name} className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 px-3.5 py-2">
      <BrandLogo name={logo} />
      <div className="flex min-w-32 flex-1 flex-col">
        <b className="text-body font-medium">{name}</b>
        {sub ? <small className="text-footnote text-muted-foreground">{sub}</small> : null}
      </div>
      {versions}
      {status}
      <div className="flex items-center justify-end gap-1.5">{actions}</div>
    </div>
  );
}

function SkeletonRows({ count }: { count: number }) {
  return (
    <div role="status" aria-label="Checking versions" className="flex flex-col">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-2.5 px-3.5 py-2.5">
          <Skeleton className="size-5" />
          <Skeleton className="h-3 w-32" />
          <Skeleton className="ml-auto h-3 w-24" />
          <Skeleton className="h-5 w-20" />
        </div>
      ))}
    </div>
  );
}

/* ----------------------------- program luar ----------------------------- */

const AGENT_BADGE: Record<AgentVersion["status"], { tone: "neutral" | "info" | "good" | "bad"; label: string }> = {
  up_to_date: { tone: "good", label: "Up to date" },
  update_available: { tone: "info", label: "Update available" },
  not_installed: { tone: "neutral", label: "Not installed" },
  check_failed: { tone: "bad", label: "Check failed" },
  check_unavailable: { tone: "neutral", label: "Latest version unknown" },
};

type Ctl = { busy: string | null; run: (key: string, action: () => Promise<void>) => Promise<void> };

function AgentRow({ agent, ctl, outcome, setOutcome, onDone, runningAll, update }: {
  agent: AgentVersion;
  ctl: Ctl;
  outcome?: Outcome;
  setOutcome: (outcome?: Outcome) => void;
  onDone: () => void;
  runningAll: boolean;
  update: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const key = `agent:${agent.agent}`;
  const updating = ctl.busy === key || (runningAll && agent.can_update && agent.needs_update);
  const locked = ctl.busy !== null;
  const badge = AGENT_BADGE[agent.status];
  const showCommand = Boolean(agent.update_command) && agent.needs_update && !agent.can_update;
  const showDownload = Boolean(agent.download_url) && agent.status !== "up_to_date";
  void onDone;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(agent.update_command ?? "");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setOutcome({ tone: "warn", title: "Couldn’t copy.", body: "Select the command and copy it by hand." });
    }
  };
  const download = () => {
    if (!agent.download_url || !openDownloadPage(agent.download_url)) setOutcome({ tone: "bad", title: "Couldn’t open the download page.", body: "The link is not a secure https address." });
  };

  return (
    <div data-dependency={agent.agent}>
      <RowShell
        logo={agent.agent}
        name={agent.name}
        versions={<Versions installed={agent.installed} latest={agent.latest} show={agent.needs_update} />}
        status={<Badge tone={badge.tone}>{badge.label}</Badge>}
        actions={
          <>
            {agent.can_update && agent.needs_update ? (
              <Button size={24} variant="secondary" disabled={locked} onClick={update}>
                {updating ? <Loader2 aria-hidden="true" className="icon-sm animate-spin motion-reduce:animate-none" /> : null}
                {updating ? "Updating…" : "Update"}
              </Button>
            ) : null}
            {showCommand ? (
              <Button size={24} variant="secondary" disabled={locked} onClick={() => void copy()}>
                {copied ? <Check aria-hidden="true" className="icon-sm" /> : <Copy aria-hidden="true" className="icon-sm" />}
                {copied ? "Copied" : "Copy command"}
              </Button>
            ) : null}
            {showDownload ? (
              <Button size={24} variant="secondary" disabled={locked} onClick={download}>
                <ExternalLink aria-hidden="true" className="icon-sm" />
                Open download page
              </Button>
            ) : null}
          </>
        }
      />
      {showCommand ? (
        <p className="mx-3.5 mb-2 ml-11 flex flex-wrap items-center gap-1.5 text-footnote text-muted-foreground">
          Run in a terminal: <code className="select-all rounded-sm bg-surface-2 px-1.5 py-px font-mono text-foreground">{agent.update_command}</code>
        </p>
      ) : null}
      {agent.status === "check_unavailable" ? <p className="mx-3.5 mb-2 ml-11 text-footnote text-muted-foreground">No official release feed exists, so Works can’t tell if a newer version is out. Open the download page to check.</p> : null}
      {agent.status === "check_failed" ? <Notice outcome={{ tone: "bad", title: "Couldn’t check.", body: `${agent.error ? `${agent.error}. ` : ""}Nothing was changed. Use Check again to retry.` }} /> : null}
      {runningAll && !updating ? <p className="mx-3.5 mb-2 ml-11 text-footnote text-muted-foreground">Skipped by Update all: Works can’t update it.</p> : null}
      {updating ? <Progress label={`Updating ${agent.name}…`} note="Works can’t show a percentage: the update runs as one step." /> : null}
      {outcome && !updating ? <Notice outcome={outcome} /> : null}
    </div>
  );
}

/* ------------------------------ aturan prompt ------------------------------ */

type DiffRow = { kind: "+" | "-" | " " | "@"; oldNo: number | ""; newNo: number | ""; text: string };

export function parseDiff(rows: string[]): DiffRow[] {
  let oldNo = 0;
  let newNo = 0;
  return rows.map((raw) => {
    const kind = raw[0];
    if (kind === "@") {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(raw);
      if (match) [oldNo, newNo] = [Number(match[1]), Number(match[2])];
      return { kind: "@", oldNo: "", newNo: "", text: raw };
    }
    if (kind === "+") return { kind, oldNo: "", newNo: newNo++, text: raw.slice(1) };
    if (kind === "-") return { kind, oldNo: oldNo++, newNo: "", text: raw.slice(1) };
    return { kind: " ", oldNo: oldNo++, newNo: newNo++, text: raw.slice(kind === " " ? 1 : 0) };
  });
}

/** Diff penuh sebagai TEKS biasa (isi datang dari internet): React meng-escape, tanpa HTML/markdown. Gutter + tanda +/- selain warna. */
function DiffView({ rows, label, onEnd, stale }: { rows: string[]; label: string; onEnd: () => void; stale?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const check = () => {
    const el = box.current;
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 2) onEnd();
  };
  useEffect(check); // hanya diff yang muat tanpa gulir langsung dianggap terbaca; yang meluap harus digulir (mouse atau keyboard: fokus lalu End)
  return (
    <div ref={box} role="region" tabIndex={0} aria-label={label} onScroll={check} className={cn("mx-2.5 max-h-60 overflow-auto rounded-control border-hairline bg-grouped-card font-mono text-footnote leading-normal", stale && "opacity-50")}>
      <div className="min-w-max">
        {parseDiff(rows).map((row, index) => (
          <div key={index} data-diff-kind={row.kind} className={cn("flex", row.kind === "+" && "bg-status-success-bg", row.kind === "-" && "bg-status-danger-bg", row.kind === "@" && "bg-surface-2 text-muted-foreground")}>
            <span aria-hidden="true" className="w-9 shrink-0 select-none border-r-[0.5px] border-border px-1.5 text-right text-muted-foreground">{row.oldNo}</span>
            <span aria-hidden="true" className="w-9 shrink-0 select-none border-r-[0.5px] border-border px-1.5 text-right text-muted-foreground">{row.newNo}</span>
            <span className={cn("w-5 shrink-0 select-none text-center font-semibold", row.kind === "+" && "text-status-success-text", row.kind === "-" && "text-status-danger-text")}>{row.kind === "-" ? "−" : row.kind === "@" ? "" : row.kind === "+" ? "+" : " "}</span>
            <span className={cn("whitespace-pre px-1.5", row.kind === "-" && "line-through decoration-status-danger-text/50")}>{row.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

type Preview = { phase: "loading" } | { phase: "error"; error: unknown } | { phase: "ready"; data: PromptRulePreview; flag?: "stale" | "busy" | "too_large" };

function PreviewPanel({ rule, preview, ctl, reload, close, apply }: { rule: PromptRuleName; preview: Preview; ctl: Ctl; reload: () => void; close: () => void; apply: () => void }) {
  const name = RULE_NAME[rule];
  // Hash pratinjau yang sudah digulir habis: pratinjau baru (hash lain) otomatis kembali "belum dibaca".
  const [readHash, setReadHash] = useState<string | null>(null);
  useEffect(() => {
    if (preview.phase === "loading") setReadHash(null);
  }, [preview.phase]);
  const frame = (children: ReactNode) => (
    <div role="group" aria-label={`${name} preview`} className="mx-3.5 mb-2.5 ml-11 overflow-hidden rounded-control border-hairline bg-surface text-footnote">
      {children}
    </div>
  );
  const footer = (extra?: ReactNode, hint?: string) => (
    <footer className="flex flex-wrap items-center gap-2 px-2.5 py-2">
      {extra}
      <Button size={24} variant="plain" onClick={close}>
        Close preview
      </Button>
      <small className="text-muted-foreground">{hint ?? `Your current ${name} rules are unchanged.`}</small>
    </footer>
  );
  if (preview.phase === "loading") return frame(<div className="px-2.5 py-2"><Progress label={`Loading ${name} preview…`} /></div>);
  if (preview.phase === "error") {
    return frame(
      <>
        <Notice outcome={{ tone: "bad", title: "Couldn’t load the preview.", body: errorText(preview.error), retry: reload }} className="mx-2.5 mt-2 ml-2.5" />
        {footer()}
      </>,
    );
  }
  const { data, flag } = preview;
  const rejected = data.status !== "up_to_date" && data.status !== "update_available" && data.status !== "check_failed";
  if (data.latest_sha === null || rejected) {
    const [title, body] = (data.error && RULE_ERROR[data.error]) || ["Couldn’t check the latest version.", data.error ?? "Try Check again later."];
    return frame(
      <>
        <Notice outcome={{ tone: "bad", title, body }} className="mx-2.5 mt-2 ml-2.5">
          {data.error === "unsafe_content" && data.detail?.length ? (
            <ul className="mt-1 list-disc pl-4">
              {data.detail.map((item, index) => (
                <li key={index}>Line {item.line}: {item.label}</li>
              ))}
            </ul>
          ) : null}
        </Notice>
        {footer(<Button size={24} variant="secondary" disabled>Apply update</Button>)}
      </>,
    );
  }
  const lines = data.lines_changed ?? 0;
  const long = lines > LONG_DIFF;
  const tooLarge = data.truncated || flag === "too_large";
  const mustRead = data.diff.length > 0 && readHash !== data.preview_hash && !tooLarge;
  const canApply = Boolean(data.preview_hash) && !tooLarge && !mustRead && ctl.busy === null && flag !== "stale";
  const delta = (data.size_new ?? 0) - (data.size_old ?? 0);
  const applying = ctl.busy === `rule:${rule}:apply`;
  return frame(
    <>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2.5 py-2 tabular-nums text-muted-foreground">
        <b className="font-semibold text-foreground">{lines} {lines === 1 ? "line" : "lines"} changed</b>
        <span>{(data.size_old ?? 0).toLocaleString("en-US")} → {(data.size_new ?? 0).toLocaleString("en-US")} bytes ({delta >= 0 ? "+" : "−"}{Math.abs(delta).toLocaleString("en-US")})</span>
        {data.preview_hash ? <span className="font-mono">preview {data.preview_hash.slice(0, 12)}</span> : null}
      </header>
      {flag === "stale" ? (
        <Notice outcome={{ tone: "warn", title: "This preview is out of date.", body: "The upstream text changed after you previewed it. Nothing was applied. Preview again and read the new diff." }} className="mx-2.5 ml-2.5">
          <div className="mt-1.5">
            <Button size={24} variant="secondary" onClick={reload}>
              <RefreshCw aria-hidden="true" className="icon-sm" />
              Preview again
            </Button>
          </div>
        </Notice>
      ) : null}
      {flag === "busy" ? <Notice outcome={{ tone: "warn", title: "Another rules update is running.", body: "Works applies one at a time. Try again in a moment." }} className="mx-2.5 ml-2.5" /> : null}
      {tooLarge ? (
        <Notice outcome={{ tone: "bad", title: "This change is too large to review in full.", body: "It cannot be applied from Works. The part shown below is only the start of the diff." }} className="mx-2.5 ml-2.5" />
      ) : long ? (
        <Notice outcome={{ tone: "warn", title: `${lines} lines changed. Read the whole diff before you apply it.`, body: `This text becomes part of the instructions in every chat that uses ${name}. A bad line changes how Works behaves, and Works can’t judge it for you. You are the reviewer.` }} className="mx-2.5 ml-2.5" />
      ) : null}
      {data.diff.length ? <>
          {flag === "stale" ? <div className="px-2.5 pb-1"><Badge tone="warn">Outdated</Badge></div> : null}
          <DiffView key={data.preview_hash ?? "none"} rows={data.diff} label={`Full diff for ${name}`} onEnd={() => setReadHash(data.preview_hash)} stale={flag === "stale"} />
        </> : <p className="px-2.5 pb-2 text-muted-foreground">No line changes.</p>}
      {footer(
        <Button size={24} variant="primary" disabled={!canApply} onClick={apply}>
          {applying ? <Loader2 aria-hidden="true" className="icon-sm animate-spin motion-reduce:animate-none" /> : null}
          {applying ? "Applying…" : "Apply update"}
        </Button>,
        mustRead ? "Scroll the diff to the end (click it, then press End) to enable Apply update." : undefined,
      )}
    </>,
  );
}

function RuleRow({ rule, ctl, outcome, setOutcome, refresh }: { rule: PromptRuleVersion; ctl: Ctl; outcome?: Outcome; setOutcome: (outcome?: Outcome) => void; refresh: () => void }) {
  const name = RULE_NAME[rule.rule];
  const [preview, setPreview] = useState<Preview | null>(null);
  const locked = ctl.busy !== null;
  const resetting = ctl.busy === `rule:${rule.rule}:reset`;
  const override = rule.source === "override";

  const load = async () => {
    setOutcome(undefined);
    setPreview({ phase: "loading" });
    try {
      setPreview({ phase: "ready", data: await dependenciesApi.preview(rule.rule), });
    } catch (error) {
      setPreview({ phase: "error", error });
    }
  };
  const apply = () => {
    if (preview?.phase !== "ready" || !preview.data.preview_hash) return;
    const { data } = preview;
    void ctl.run(`rule:${rule.rule}:apply`, async () => {
      try {
        const result = await dependenciesApi.applyRule(rule.rule, data.preview_hash as string);
        if (result.ok) {
          setPreview(null);
          setOutcome({ tone: "ok", title: `${name} rules updated ${result.from_sha ?? "?"} → ${result.to_sha ?? "?"}.`, body: "New chats use the new text. Chats already open keep the old text until they restart." });
          refresh();
        } else {
          const [title, body] = RULE_ERROR[result.error ?? ""] ?? ["Update failed.", result.error ?? "Nothing was written."];
          setPreview(null);
          setOutcome({ tone: "bad", title, body, retry: () => void load() });
        }
      } catch (error) {
        const code = errorCode(error);
        const flag = code === "preview_changed" ? "stale" : code === "diff_too_large" ? "too_large" : code === "busy" ? "busy" : undefined;
        if (flag) setPreview({ phase: "ready", data, flag });
        else setPreview({ phase: "error", error });
      }
    });
  };
  const reset = () =>
    void ctl.run(`rule:${rule.rule}:reset`, async () => {
      try {
        const result = await dependenciesApi.resetRule(rule.rule);
        setPreview(null);
        if (result.ok) {
          setOutcome({ tone: "ok", title: `${name} reset to built-in (${result.from_sha ?? "?"} → ${result.to_sha ?? "?"}).`, body: "The downloaded copy was deleted. New chats use the text shipped with Works. Recorded in the audit log." });
          refresh();
        } else {
          setOutcome({ tone: "bad", title: "Reset failed.", body: `${RULE_ERROR[result.error ?? ""]?.[0] ?? result.error ?? "Nothing was changed."}`, retry: reset });
        }
      } catch (error) {
        setOutcome({ tone: "bad", title: "Reset failed.", body: errorText(error), retry: reset });
      }
    });

  const badge = rule.status === "update_available" ? <Badge tone="info">Update available</Badge> : rule.status === "check_failed" ? <Badge tone="bad">Check failed</Badge> : <Badge tone="good">Up to date</Badge>;
  return (
    <div data-dependency={rule.rule}>
      <RowShell
        logo={rule.rule}
        name={name}
        sub={<Badge tone={override ? "warn" : "neutral"}>{override ? "Override active" : "Built-in"}</Badge>}
        versions={<Versions installed={rule.installed_sha} latest={rule.latest_sha} show={rule.needs_update} />}
        status={badge}
        actions={
          <>
            {rule.needs_update ? (
              <Button size={24} variant="secondary" disabled={locked || preview?.phase === "loading"} aria-expanded={Boolean(preview)} onClick={() => void load()}>
                Preview
              </Button>
            ) : null}
            {override ? (
              <Button size={24} variant="secondary" disabled={locked} onClick={reset}>
                {resetting ? <Loader2 aria-hidden="true" className="icon-sm animate-spin motion-reduce:animate-none" /> : null}
                {resetting ? "Resetting…" : "Reset to built-in"}
              </Button>
            ) : null}
          </>
        }
      />
      {rule.status === "check_failed" ? <Notice outcome={{ tone: "bad", title: "Couldn’t check.", body: `${rule.error ? `${rule.error}. ` : ""}Your current rules are unchanged.` }} /> : null}
      {preview ? <PreviewPanel rule={rule.rule} preview={preview} ctl={ctl} reload={() => void load()} close={() => setPreview(null)} apply={apply} /> : null}
      {ctl.busy === `rule:${rule.rule}:apply` ? <Progress label={`Applying ${name} update…`} /> : null}
      {resetting ? <Progress label={`Resetting ${name} to built-in…`} /> : null}
      {outcome ? <Notice outcome={outcome} /> : null}
    </div>
  );
}

/* --------------------------------- kartu --------------------------------- */

function GroupHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 border-t-[0.5px] border-border px-3.5 pb-1 pt-2.5">
      <h3 className="text-caption font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children ? <span className="ml-auto flex items-center gap-1.5">{children}</span> : null}
    </div>
  );
}

function allSummary(all: AgentUpdateAll, retry: () => void): Outcome {
  return {
    tone: all.failed ? "bad" : "ok",
    title: `Update all finished: ${all.updated} updated${all.failed ? `, ${all.failed} failed` : ""}, ${all.results.filter((r) => r.skipped).length} skipped.`,
    body: all.results.map((r) => `${r.agent}: ${r.ok ? `${r.from_version ?? "?"} → ${r.to_version ?? "?"}` : r.skipped ? `skipped (${r.skipped.replace(/_/g, " ")})` : `failed (${AGENT_ERROR[r.error ?? ""] ?? r.error ?? "unknown"})`}`).join(" · "),
    retry: all.failed ? retry : undefined,
  };
}

export function DependenciesCard() {
  const queryClient = useQueryClient();
  // Satu pemeriksaan otomatis tiap halaman dibuka (mount); Check again memanggil refetch.
  const forceRefresh = useRef(false); // true hanya selama Check again: backend melewati cache (dengan batas laju)
  const agents = useQuery({ queryKey: ["dependencies", "agents"], queryFn: () => dependenciesApi.agents(forceRefresh.current), refetchOnWindowFocus: false });
  const rules = useQuery({ queryKey: ["dependencies", "rules"], queryFn: () => dependenciesApi.rules(forceRefresh.current), refetchOnWindowFocus: false });
  const checkAgain = () => {
    forceRefresh.current = true;
    void Promise.all([agents.refetch(), rules.refetch()]).finally(() => {
      forceRefresh.current = false;
    });
  };
  const [busy, setBusy] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome | undefined>>({});
  const setOutcome = (key: string) => (outcome?: Outcome) => setOutcomes((current) => ({ ...current, [key]: outcome }));
  const checking = agents.isFetching || rules.isFetching;
  const ctl: Ctl = {
    busy: busy ?? (checking ? "check" : null),
    run: async (key, action) => {
      setBusy(key);
      try {
        await action();
      } finally {
        setBusy(null);
      }
    },
  };
  const refreshAgents = () => void queryClient.invalidateQueries({ queryKey: ["dependencies", "agents"] });
  const refreshRules = () => void queryClient.invalidateQueries({ queryKey: ["dependencies", "rules"] });

  const updateAgent = (agent: AgentVersion) =>
    void ctl.run(`agent:${agent.agent}`, async () => {
      setOutcome(agent.agent)(undefined);
      try {
        const result = await dependenciesApi.updateAgent(agent.agent);
        if (result.ok) {
          setOutcome(agent.agent)({ tone: "ok", title: `Updated ${agent.name} ${result.from_version ?? "?"} → ${result.to_version ?? "?"}.`, body: `Restart open ${agent.name} sessions to use the new version.` });
          refreshAgents();
        } else {
          setOutcome(agent.agent)({ tone: "bad", title: "Update failed.", body: `${AGENT_ERROR[result.error ?? ""] ?? result.error ?? "Unknown error"}. ${agent.name} was not changed by Works.`, output: result.output || undefined, retry: () => updateAgent(agent) });
        }
      } catch (error) {
        setOutcome(agent.agent)(
          errorCode(error) === "busy"
            ? { tone: "warn", title: "Another update is running.", body: "Works runs one update at a time. Try again when it finishes.", retry: () => updateAgent(agent) }
            : { tone: "bad", title: "Update failed.", body: `${errorText(error)} ${agent.name} was not changed by Works.`, retry: () => updateAgent(agent) },
        );
      }
    });
  const updateAll = () =>
    void ctl.run("all", async () => {
      setOutcomes((current) => ({ ...current, all: undefined }));
      try {
        const all = await dependenciesApi.updateAll();
        setOutcome("all")(allSummary(all, updateAll));
        refreshAgents();
      } catch (error) {
        setOutcome("all")(errorCode(error) === "busy" ? { tone: "warn", title: "Another update is running.", body: "Works runs one update at a time. Try again when it finishes.", retry: updateAll } : { tone: "bad", title: "Update all failed.", body: errorText(error), retry: updateAll });
      }
    });

  const list = agents.data ?? [];
  const canAll = list.some((agent) => agent.can_update && agent.needs_update);
  const runningAll = busy === "all";
  return (
    <PaneCard
      title="Dependencies"
      note="Programs and prompt rules Works uses"
      actions={
        <>
          <Button size={24} variant="secondary" disabled={ctl.busy !== null} onClick={checkAgain}>
            <RefreshCw aria-hidden="true" className={cn("icon-sm", checking && "animate-spin motion-reduce:animate-none")} />
            {checking ? "Checking…" : "Check again"}
          </Button>
          <Button size={24} variant="secondary" disabled={!canAll || ctl.busy !== null} onClick={updateAll}>
            {runningAll ? <Loader2 aria-hidden="true" className="icon-sm animate-spin motion-reduce:animate-none" /> : null}
            {runningAll ? "Updating…" : "Update all"}
          </Button>
        </>
      }
    >
      <GroupHeader title="External programs" />
      {outcomes.all ? <Notice outcome={outcomes.all} /> : null}
      {runningAll ? <Notice outcome={{ tone: "info", title: "Update all in progress.", body: "Updating the programs Works can update. The others are skipped." }} /> : null}
      {agents.isPending ? (
        <SkeletonRows count={4} />
      ) : agents.isError ? (
        <Notice outcome={{ tone: "bad", title: "Couldn’t check program versions.", body: `${errorText(agents.error)} Nothing was changed.`, retry: () => void agents.refetch() }} />
      ) : (
        list.map((agent) => <AgentRow key={agent.agent} agent={agent} ctl={ctl} outcome={outcomes[agent.agent]} setOutcome={setOutcome(agent.agent)} onDone={refreshAgents} runningAll={runningAll} update={() => updateAgent(agent)} />)
      )}
      {list.length === 0 && !agents.isPending && !agents.isError ? <p className="px-3.5 py-2 text-footnote text-muted-foreground">No programs to check.</p> : null}
      <GroupHeader title="Prompt rules" />
      {rules.isPending ? (
        <SkeletonRows count={2} />
      ) : rules.isError ? (
        <Notice outcome={{ tone: "bad", title: "Couldn’t check prompt rules.", body: `${errorText(rules.error)} Your current rules are unchanged.`, retry: () => void rules.refetch() }} />
      ) : (
        (rules.data ?? []).map((rule) => <RuleRow key={rule.rule} rule={rule} ctl={ctl} outcome={outcomes[rule.rule]} setOutcome={setOutcome(rule.rule)} refresh={refreshRules} />)
      )}
    </PaneCard>
  );
}
