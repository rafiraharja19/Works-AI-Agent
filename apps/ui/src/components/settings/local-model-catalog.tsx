import { useEffect, useState, useSyncExternalStore } from "react";
import { ProviderLogo } from "@/components/provider-logo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge, PaneCard, QueryState, inputClass } from "@/components/kit";
import { StartLocalButton } from "@/components/settings/start-local-button";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { UnstyledButton } from "@/components/ui/unstyled";
import {
  LocalPullError,
  providersApi,
  type LocalCatalogGroup,
  type LocalCatalogModel,
  type LocalModelCapabilities,
  type LocalPullSnapshot,
} from "@/lib/settings-api";

const GROUP_ORDER: LocalCatalogGroup[] = ["Coding", "General", "Small & fast", "Vision", "Embeddings", "Cloud"];
const DISK_RESERVE_MIN = 256 * 1024 * 1024;

// --- formatters ---------------------------------------------------------------------------------------------------------

export function formatParams(params: number): string {
  if (params < 1) return `${Math.round(params * 1000)}M`;
  return Number.isInteger(params) ? `${params}B` : `${Number(params.toFixed(1))}B`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1_000_000_000) return `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;
  const gb = bytes / 1_000_000_000;
  return `${gb >= 10 && Math.abs(gb - Math.round(gb)) < 0.05 ? Math.round(gb) : gb.toFixed(1)} GB`;
}

export function formatContext(tokens: number): string {
  return tokens >= 1024 ? `${Math.round(tokens / 1024)}K` : String(tokens);
}

function formatSpeed(bps: number): string {
  if (bps >= 1_000_000) return `${bps >= 10_000_000 ? Math.round(bps / 1_000_000) : (bps / 1_000_000).toFixed(1)} MB/s`;
  return `${Math.max(1, Math.round(bps / 1_000))} KB/s`;
}

function formatEta(seconds: number): string {
  if (seconds < 60) return `about ${Math.max(1, Math.round(seconds))} s left`;
  if (seconds < 3600) return `about ${Math.max(1, Math.round(seconds / 60))} min left`;
  return `about ${(seconds / 3600).toFixed(1)} h left`;
}

export function capabilityLabels(caps: LocalModelCapabilities): string[] {
  const out: string[] = [];
  if (caps.tools) out.push("Tools");
  if (caps.vision) out.push("Vision");
  if (caps.thinking) out.push("Thinking");
  if (caps.embedding) out.push("Embeddings");
  return out;
}

export function requiredBytesFor(entry: LocalCatalogModel): number {
  const size = entry.size_bytes ?? 0;
  const already = entry.installed_size_bytes ?? 0;
  return Math.max(size + Math.max(Math.floor(size / 10), DISK_RESERVE_MIN) - already, DISK_RESERVE_MIN);
}

// --- shared pull store (persists across sheet close/reopen) -------------------------------------------------------------

export type PullViewState = {
  model: string;
  state: "running" | "done" | "cancelled" | "failed";
  status: string;
  completed: number;
  total: number;
  code: string | null;
  requiredBytes?: number;
  freeBytes?: number;
  speedBps: number | null;
  etaSeconds: number | null;
  streaming: boolean;
};

type StoreSnapshot = {
  pull: PullViewState | null;
  signinRequired: boolean;
  signinGuideOpen: boolean;
  cancelling: boolean;
};

const EMPTY_STORE: StoreSnapshot = { pull: null, signinRequired: false, signinGuideOpen: false, cancelling: false };

let store: StoreSnapshot = EMPTY_STORE;
let lastSampleAt = 0;
let lastSampleBytes = 0;
const listeners = new Set<() => void>();
const doneListeners = new Set<(entry: LocalCatalogModel) => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function setStore(patch: Partial<StoreSnapshot>) {
  store = { ...store, ...patch };
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return store;
}

/** Hanya untuk pembersihan antar-tes Vitest. */
export function resetLocalPullStore() {
  store = EMPTY_STORE;
  lastSampleAt = 0;
  lastSampleBytes = 0;
  doneListeners.clear();
  emit();
}

function computeProgressMetrics(completed: number, total: number, prevSpeed: number | null): { speedBps: number | null; etaSeconds: number | null } {
  const now = Date.now();
  let speedBps = prevSpeed;
  if (lastSampleAt > 0 && completed > lastSampleBytes) {
    const dt = (now - lastSampleAt) / 1000;
    if (dt >= 0.2) {
      const instant = (completed - lastSampleBytes) / dt;
      speedBps = prevSpeed ? prevSpeed * 0.6 + instant * 0.4 : instant;
      lastSampleAt = now;
      lastSampleBytes = completed;
    }
  } else if (lastSampleAt === 0 || completed < lastSampleBytes) {
    lastSampleAt = now;
    lastSampleBytes = completed;
  }
  const etaSeconds = speedBps && speedBps > 0 && total > completed ? (total - completed) / speedBps : null;
  return { speedBps, etaSeconds };
}

function syncFromServer(serverPull: LocalPullSnapshot | null) {
  if (store.pull?.streaming) return;
  if (!serverPull) return;
  if (serverPull.state === "running") {
    const prev = store.pull?.model === serverPull.model ? store.pull : null;
    const { speedBps, etaSeconds } = computeProgressMetrics(serverPull.completed, serverPull.total, prev?.speedBps ?? null);
    setStore({
      pull: {
        model: serverPull.model,
        state: "running",
        status: serverPull.status,
        completed: serverPull.completed,
        total: serverPull.total,
        code: null,
        speedBps,
        etaSeconds,
        streaming: false,
      },
    });
  } else if (store.pull?.state === "running" && store.pull.model === serverPull.model) {
    setStore({
      pull: {
        ...store.pull,
        state: serverPull.state,
        status: serverPull.status,
        completed: serverPull.completed,
        total: serverPull.total,
        code: serverPull.code,
        speedBps: null,
        etaSeconds: null,
        streaming: false,
      },
    });
  }
}

async function startPull(entry: LocalCatalogModel) {
  if (store.pull?.state === "running") return;
  lastSampleAt = Date.now();
  lastSampleBytes = 0;
  setStore({
    signinRequired: entry.runs_on === "cloud" ? false : store.signinRequired,
    signinGuideOpen: entry.runs_on === "cloud" ? false : store.signinGuideOpen,
    cancelling: false,
    pull: {
      model: entry.ref,
      state: "running",
      status: "starting",
      completed: 0,
      total: entry.size_bytes ?? 0,
      code: null,
      speedBps: null,
      etaSeconds: null,
      streaming: true,
    },
  });

  let sawTerminal = false;
  try {
    await providersApi.pullLocalModel(entry.ref, (kind, data) => {
      if (kind === "progress") {
        const total = data.total > 0 ? data.total : (entry.size_bytes ?? 0);
        const { speedBps, etaSeconds } = computeProgressMetrics(data.completed, total, store.pull?.speedBps ?? null);
        setStore({
          pull: {
            model: data.model || entry.ref,
            state: "running",
            status: data.status,
            completed: data.completed,
            total,
            code: null,
            speedBps,
            etaSeconds,
            streaming: true,
          },
        });
      } else if (kind === "done") {
        sawTerminal = true;
        const total = data.total > 0 ? data.total : (entry.size_bytes ?? 0);
        setStore({
          cancelling: false,
          pull: {
            model: data.model || entry.ref,
            state: "done",
            status: "success",
            completed: total,
            total,
            code: null,
            speedBps: null,
            etaSeconds: null,
            streaming: false,
          },
        });
        doneListeners.forEach((listener) => listener(entry));
      } else if (kind === "cancelled") {
        sawTerminal = true;
        setStore({
          cancelling: false,
          pull: {
            model: data.model || entry.ref,
            state: "cancelled",
            status: data.status,
            completed: data.completed,
            total: data.total || (entry.size_bytes ?? 0),
            code: null,
            speedBps: null,
            etaSeconds: null,
            streaming: false,
          },
        });
      } else if (kind === "error") {
        sawTerminal = true;
        setStore({
          cancelling: false,
          pull: {
            model: data.model || entry.ref,
            state: "failed",
            status: data.status,
            completed: data.completed,
            total: data.total || (entry.size_bytes ?? 0),
            code: data.code ?? "ollama_error",
            speedBps: null,
            etaSeconds: null,
            streaming: false,
          },
        });
      }
    });
    const current = getSnapshot().pull;
    if (!sawTerminal && current?.model === entry.ref && current.state === "running") {
      setStore({ pull: { ...current, streaming: false } });
    }
  } catch (error) {
    if (error instanceof LocalPullError && error.code === "ollama_signin_required") {
      setStore({ signinRequired: true, pull: null, cancelling: false });
      return;
    }
    const code = error instanceof LocalPullError ? (error.code ?? "ollama_error") : "ollama_unreachable";
    const requiredBytes = error instanceof LocalPullError ? error.requiredBytes : undefined;
    const freeBytes = error instanceof LocalPullError ? error.freeBytes : undefined;
    setStore({
      cancelling: false,
      pull: {
        model: entry.ref,
        state: "failed",
        status: "failed",
        completed: store.pull?.completed ?? 0,
        total: store.pull?.total ?? (entry.size_bytes ?? 0),
        code,
        requiredBytes,
        freeBytes,
        speedBps: null,
        etaSeconds: null,
        streaming: false,
      },
    });
  }
}

async function cancelPull() {
  if (store.cancelling) return;
  setStore({ cancelling: true });
  try {
    const res = await providersApi.cancelLocalPull();
    if (res.status === "cancelled" || res.status === "idle") {
      setStore({
        cancelling: false,
        pull: store.pull ? { ...store.pull, state: "cancelled", streaming: false, speedBps: null, etaSeconds: null } : null,
      });
    } else {
      setStore({ cancelling: false });
    }
  } catch {
    setStore({ cancelling: false });
  }
}

function pullErrorMessage(pull: PullViewState): string {
  if (pull.code === "insufficient_disk") {
    if (pull.requiredBytes != null && pull.freeBytes != null) {
      return `Needs ${formatBytes(pull.requiredBytes)}, but only ${formatBytes(pull.freeBytes)} is free. Free up space, then try again.`;
    }
    return "Not enough free disk space for this model. Free up space, then try again.";
  }
  if (pull.code === "pull_in_progress") {
    return "Another model is already downloading. Wait for it to finish, then try again.";
  }
  if (pull.code === "ollama_unreachable") {
    const at = pull.total > 0 && pull.completed > 0 ? ` at ${formatBytes(pull.completed)} of ${formatBytes(pull.total)}` : "";
    return `Download stopped${at}: Ollama stopped answering. Try again continues where it stopped.`;
  }
  const at = pull.total > 0 && pull.completed > 0 ? ` at ${formatBytes(pull.completed)} of ${formatBytes(pull.total)}` : "";
  return `Download stopped${at}. Try again continues where it stopped.`;
}

function progressCaption(pull: PullViewState): { pct: number; text: string; valueText: string } {
  const total = pull.total;
  const completed = Math.min(pull.completed, total || pull.completed);
  const pct = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
  if (pull.status === "verifying sha256 digest") {
    return { pct: 100, text: "Verifying download…", valueText: "Verifying download" };
  }
  if (pull.status === "writing manifest") {
    return { pct: 100, text: "Finishing up…", valueText: "Finishing up" };
  }
  if (total <= 0) {
    return { pct: 0, text: "Starting download…", valueText: "Starting download" };
  }
  const parts = [`${pct}%`, `${formatBytes(completed)} of ${formatBytes(total)}`];
  if (pull.speedBps) parts.push(formatSpeed(pull.speedBps));
  if (pull.etaSeconds) parts.push(formatEta(pull.etaSeconds));
  return { pct, text: parts.join(" · "), valueText: `${pct}%, ${formatBytes(completed)} of ${formatBytes(total)}` };
}

// --- components ---------------------------------------------------------------------------------------------------------

export function useLocalPullState(): StoreSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * Accordion katalog model Ollama (25.8, mockup 22.2-f0): dipakai di kartu "Get Ollama models" (pane Models & keys)
 * dan di bagian "Get more" langkah 3 sheet Add provider.
 */
export function LocalModelCatalog({
  mode,
  registeredIds,
  onModelReady,
  onChooseRole,
}: {
  mode: "card" | "sheet";
  registeredIds?: Set<string>;
  onModelReady?: (entry: LocalCatalogModel) => Promise<void> | void;
  onChooseRole?: () => void;
}) {
  const queryClient = useQueryClient();
  const state = useLocalPullState();
  const query = useQuery({
    queryKey: ["local-models"],
    queryFn: providersApi.localModels,
    refetchInterval: state.pull?.state === "running" && !state.pull.streaming ? 1000 : false,
  });

  const [q, setQ] = useState("");
  const [openRef, setOpenRef] = useState<string | null>(null);
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>({});
  const [confirmEntry, setConfirmEntry] = useState<LocalCatalogModel | null>(null);

  useEffect(() => {
    if (query.data) syncFromServer(query.data.pull);
  }, [query.data]);

  useEffect(() => {
    const onDone = (entry: LocalCatalogModel) => {
      void queryClient.invalidateQueries({ queryKey: ["local-models"] });
      if (onModelReady) void onModelReady(entry);
    };
    doneListeners.add(onDone);
    return () => {
      doneListeners.delete(onDone);
    };
  }, [onModelReady, queryClient]);

  const data = query.data;
  const models = data?.models ?? [];
  const ollamaReachable = data?.ollama_reachable ?? true;
  const diskFree = data?.disk_free_bytes ?? null;
  const pull = state.pull;
  const busy = pull?.state === "running";

  const needle = q.trim().toLowerCase();
  const hits = models.filter((entry) => {
    if (!needle) return true;
    return (
      entry.ref.toLowerCase().includes(needle) ||
      entry.group.toLowerCase().includes(needle) ||
      capabilityLabels(entry.capabilities).join(" ").toLowerCase().includes(needle)
    );
  });

  const groups = GROUP_ORDER.map((group) => ({
    name: group,
    rows: hits.filter((entry) => entry.group === group),
  })).filter((group) => group.rows.length > 0);

  const isGroupOpen = (name: LocalCatalogGroup, rows: LocalCatalogModel[]) => {
    if (needle) return true;
    if (groupOpen[name] !== undefined) return groupOpen[name];
    return rows.some((entry) => entry.ref === openRef);
  };

  const isInstalled = (entry: LocalCatalogModel) =>
    entry.installed || (pull?.model === entry.ref && pull.state === "done");
  const isCloudAdded = (entry: LocalCatalogModel) =>
    entry.runs_on === "cloud" && (isInstalled(entry) || Boolean(registeredIds?.has(entry.ref)));

  const confirmShort = confirmEntry && diskFree !== null ? diskFree < requiredBytesFor(confirmEntry) : false;
  const confirmSize = confirmEntry?.size_bytes ?? 0;
  const confirmRequired = confirmEntry ? requiredBytesFor(confirmEntry) : 0;

  if (mode === "sheet") {
    if (query.isLoading) return <Spinner label="Loading catalog…" className="mt-2" />;
    if (query.isError) return <p className="mt-2 text-footnote text-muted-foreground">Could not load the Ollama catalog.</p>;
  }

  const content = (
    <>
      {!ollamaReachable ? (
        <div role="status" className={`flex flex-wrap items-center gap-2 rounded-control border-hairline bg-warning-bg px-3 py-2 text-footnote text-warning ${mode === "card" ? "mx-3.5 mb-2.5" : "mt-2"}`}>
          <span className="min-w-0 flex-1">Ollama is not running. Start it to download models.</span>
          <span className="shrink-0 [&>div]:mt-0">
            <StartLocalButton
              presetId="ollama"
              onStarted={() => {
                void queryClient.invalidateQueries({ queryKey: ["local-models"] });
                void queryClient.invalidateQueries({ queryKey: ["local-runtime-status"] });
              }}
            />
          </span>
        </div>
      ) : null}

      {mode === "card" ? (
        <div className="flex items-center gap-2.5 px-3.5 pb-2.5">
          <input
            type="search"
            aria-label="Search the Ollama catalog"
            placeholder="Search the catalog"
            className={`${inputClass} min-w-0 flex-1`}
            value={q}
            onChange={(event) => setQ(event.target.value)}
          />
          {needle ? <span className="shrink-0 text-footnote text-muted-foreground">{`${hits.length} of ${models.length}`}</span> : null}
        </div>
      ) : null}

      <div className={mode === "sheet" ? "mt-2 overflow-hidden rounded-control border-hairline" : ""}>
        {hits.length === 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t-[0.5px] border-border px-3.5 py-3 text-callout text-muted-foreground first:border-t-0">
            <span>{`No model matches “${q.trim()}”.`}</span>
            <Button size={24} variant="plain" onClick={() => setQ("")}>
              Clear search
            </Button>
          </div>
        ) : (
          groups.map((group) => {
            const expanded = isGroupOpen(group.name, group.rows);
            const installedCount = group.rows.filter((entry) => (entry.runs_on === "cloud" ? isCloudAdded(entry) : isInstalled(entry))).length;
            const activePullEntry = pull?.state === "running" ? group.rows.find((entry) => entry.ref === pull.model) : undefined;
            const groupProg = activePullEntry && pull ? progressCaption(pull) : null;
            return (
              <div key={group.name} role="group" aria-label={group.name} className="border-t-[0.5px] border-border first:border-t-0">
                <UnstyledButton
                  type="button"
                  aria-expanded={expanded}
                  disabled={Boolean(needle)}
                  onClick={() => setGroupOpen((current) => ({ ...current, [group.name]: !expanded }))}
                  className="flex w-full items-center gap-2 bg-surface px-3.5 py-1.5 text-left text-callout hover:bg-surface-2 disabled:cursor-default disabled:hover:bg-surface"
                >
                  {expanded ? <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
                  <span className="font-medium">{group.name}</span>
                  <small className="text-footnote text-muted-foreground">
                    {`${group.rows.length} ${group.rows.length === 1 ? "model" : "models"}${installedCount ? ` · ${installedCount} ${group.name === "Cloud" ? "added" : "installed"}` : ""}`}
                  </small>
                  {!expanded && activePullEntry && groupProg ? (
                    <span className="ml-auto flex min-w-0 items-center gap-2 text-footnote text-muted-foreground">
                      <Spinner className="shrink-0" />
                      <span className="truncate font-mono">{`${activePullEntry.ref} · ${groupProg.pct}%`}</span>
                      <span
                        role="progressbar"
                        aria-label={`Downloading ${activePullEntry.ref}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={groupProg.pct}
                        aria-valuetext={groupProg.valueText}
                        className="h-1 w-20 shrink-0 overflow-hidden rounded-full bg-surface-2"
                      >
                        <span
                          className="block h-full rounded-full bg-accent transition-[width] duration-(--duration-fast) ease-(--ease-standard) motion-reduce:transition-none"
                          style={{ width: `${groupProg.pct}%` }}
                        />
                      </span>
                    </span>
                  ) : null}
                </UnstyledButton>

                {group.name === "Cloud" && expanded ? (
                  <div className="mx-3.5 my-2 flex flex-wrap items-center gap-2 rounded-control border-hairline bg-info-bg px-3 py-2 text-footnote text-info">
                    <span className="min-w-0 flex-1">
                      {state.signinRequired
                        ? "Sign in to Ollama to use cloud models. Your messages and what the agent reads are then sent to Ollama."
                        : "These models run on Ollama's servers. Your messages and what the agent reads are sent to Ollama."}
                    </span>
                    {state.signinRequired ? (
                      <Button
                        size={24}
                        variant="secondary"
                        onClick={() => setStore({ signinGuideOpen: !state.signinGuideOpen })}
                      >
                        Sign in to Ollama
                      </Button>
                    ) : null}
                    {state.signinRequired && state.signinGuideOpen ? (
                      <div className="flex basis-full flex-wrap items-center gap-2 border-t-[0.5px] border-border pt-2 text-foreground">
                        <span className="min-w-0 flex-1">
                          Run <code className="font-mono text-inline">ollama signin</code> in a terminal, then try again.
                        </span>
                        <Button
                          size={24}
                          variant="secondary"
                          onClick={() => {
                            setStore({ signinRequired: false, signinGuideOpen: false });
                            void queryClient.invalidateQueries({ queryKey: ["local-models"] });
                          }}
                        >
                          Check again
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {expanded ? (
                  <ul>
                    {group.rows.map((entry) => {
                      const cloud = entry.runs_on === "cloud";
                      const caps = capabilityLabels(entry.capabilities);
                      const isOpen = openRef === entry.ref;
                      const isThisPull = pull?.model === entry.ref;
                      const isDownloading = isThisPull && pull.state === "running";
                      const isFailed = isThisPull && pull.state === "failed";
                      const isJustDone = isThisPull && pull.state === "done";
                      const installed = isInstalled(entry);
                      const cloudAdded = isCloudAdded(entry);
                      const tight = !cloud && !installed && diskFree !== null && diskFree < requiredBytesFor(entry);
                      const summary = cloud
                        ? [formatParams(entry.params), "runs on Ollama's servers", caps.length ? caps.join(", ") : null].filter(Boolean).join(" · ")
                        : [
                            formatParams(entry.params),
                            entry.size_bytes != null ? formatBytes(entry.size_bytes) : null,
                            entry.min_ram_gb != null ? `needs ${entry.min_ram_gb} GB RAM` : null,
                            caps.length ? caps.join(", ") : null,
                          ]
                            .filter(Boolean)
                            .join(" · ");
                      const prog = isDownloading && pull ? progressCaption(pull) : null;

                      return (
                        <li key={entry.ref} className="border-t-[0.5px] border-border">
                          <div className="flex flex-wrap items-center gap-2 px-3.5 py-2">
                            <UnstyledButton
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() => setOpenRef(isOpen ? null : entry.ref)}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left text-callout hover:text-foreground"
                            >
                              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="truncate font-mono font-medium">{entry.ref}</span>
                                <span className="text-footnote text-muted-foreground">{summary}</span>
                              </span>
                              {isOpen ? (
                                <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                              ) : (
                                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                              )}
                            </UnstyledButton>

                            <span className="flex shrink-0 items-center gap-1.5">
                              {cloud ? (
                                <>
                                  <Badge tone="info">Cloud</Badge>
                                  {cloudAdded ? (
                                    <Badge tone="good">Added</Badge>
                                  ) : (
                                    <Button
                                      size={24}
                                      variant="secondary"
                                      disabled={!ollamaReachable || busy}
                                      aria-label={`Add ${entry.ref}`}
                                      onClick={() => void startPull(entry)}
                                    >
                                      {isDownloading ? "Adding…" : "Add"}
                                    </Button>
                                  )}
                                </>
                              ) : installed && !isDownloading ? (
                                <Badge tone="good">Installed</Badge>
                              ) : isDownloading ? (
                                <Button
                                  size={24}
                                  variant="secondary"
                                  disabled={state.cancelling}
                                  aria-label={`Cancel download of ${entry.ref}`}
                                  onClick={() => void cancelPull()}
                                >
                                  {state.cancelling ? "Cancelling…" : "Cancel"}
                                </Button>
                              ) : isFailed ? (
                                <Button
                                  size={24}
                                  variant="secondary"
                                  disabled={!ollamaReachable || busy}
                                  onClick={() => setConfirmEntry(entry)}
                                >
                                  Try again
                                </Button>
                              ) : (
                                <>
                                  {tight ? <Badge tone="warn">Not enough space</Badge> : null}
                                  <Button
                                    size={24}
                                    variant="secondary"
                                    disabled={!ollamaReachable || busy}
                                    title={busy ? "One download at a time" : undefined}
                                    aria-label={`Download ${entry.ref}`}
                                    onClick={() => setConfirmEntry(entry)}
                                  >
                                    Download
                                  </Button>
                                </>
                              )}
                            </span>
                          </div>

                          {isDownloading && prog ? (
                            <div className="px-3.5 pb-2.5">
                              <div
                                role="progressbar"
                                aria-label={`Downloading ${entry.ref}`}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={prog.pct}
                                aria-valuetext={prog.valueText}
                                className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
                              >
                                <div
                                  className="h-full rounded-full bg-accent transition-[width] duration-(--duration-fast) ease-(--ease-standard) motion-reduce:transition-none"
                                  style={{ width: `${prog.pct}%` }}
                                />
                              </div>
                              <p className="mt-1 text-footnote text-muted-foreground">{prog.text}</p>
                            </div>
                          ) : null}

                          {isFailed && pull ? (
                            <p role="alert" className="mx-3.5 mb-2.5 rounded-control border-hairline bg-status-danger-bg px-3 py-2 text-footnote text-destructive-text">
                              {pullErrorMessage(pull)}
                            </p>
                          ) : null}

                          {isJustDone && mode === "card" ? (
                            <p className="flex flex-wrap items-center gap-1.5 px-3.5 pb-2.5 text-footnote text-muted-foreground">
                              <span>Added to Models. Not used by any role yet.</span>
                              {onChooseRole ? (
                                <Button size={24} variant="plain" onClick={onChooseRole}>
                                  Choose a role
                                </Button>
                              ) : null}
                            </p>
                          ) : null}

                          {isOpen ? (
                            <div
                              role="group"
                              aria-label={`Details of ${entry.ref}`}
                              className="grid grid-cols-1 gap-x-4 gap-y-2 border-t-[0.5px] border-border bg-surface/40 px-3.5 py-2.5 text-footnote sm:grid-cols-2"
                            >
                              <div>
                                <span className="block text-muted-foreground">Parameters</span>
                                <span>{formatParams(entry.params)}</span>
                              </div>
                              {!cloud && entry.quant ? (
                                <div>
                                  <span className="block text-muted-foreground">Quantization</span>
                                  <span className="font-mono">{entry.quant}</span>
                                </div>
                              ) : null}
                              <div>
                                <span className="block text-muted-foreground">Download size</span>
                                <span>{cloud ? "None. Only the name is added." : entry.size_bytes != null ? formatBytes(entry.size_bytes) : "Unknown"}</span>
                              </div>
                              <div>
                                <span className="block text-muted-foreground">Context</span>
                                <span>{`${formatContext(entry.context_tokens)} tokens`}</span>
                              </div>
                              <div>
                                <span className="block text-muted-foreground">Can do</span>
                                <span>{caps.length ? caps.join(", ") : "Text only"}</span>
                              </div>
                              <div>
                                <span className="block text-muted-foreground">License</span>
                                <span>{entry.license}</span>
                              </div>
                              <div>
                                <span className="block text-muted-foreground">Memory needed</span>
                                <span>{cloud ? "None on this computer" : entry.min_ram_gb != null ? `About ${entry.min_ram_gb} GB RAM` : "Unknown"}</span>
                              </div>
                              <div>
                                <span className="block text-muted-foreground">Runs on</span>
                                <span>{cloud ? "Ollama's servers" : "This computer"}</span>
                              </div>
                              <div className="sm:col-span-2">
                                <span className="block text-muted-foreground">Source</span>
                                <span>
                                  <a href={entry.source_url} target="_blank" rel="noreferrer" className="text-accent-link underline">
                                    {entry.source_url.replace(/^https:\/\//, "")}
                                  </a>
                                  {` · checked ${entry.verified_at}${cloud ? "" : ". Memory is an estimate, not a promise."}`}
                                </span>
                              </div>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmEntry)}
        onOpenChange={(open) => !open && setConfirmEntry(null)}
        title={confirmEntry ? `Download ${confirmEntry.ref}?` : "Download model?"}
        description={
          confirmEntry && confirmEntry.size_bytes != null
            ? `${formatBytes(confirmEntry.size_bytes)} from ollama.com. You can keep using Works while it downloads.`
            : "Download this model from ollama.com. You can keep using Works while it downloads."
        }
        confirmLabel="Download"
        cancelLabel="Cancel"
        confirmDisabled={confirmShort}
        onConfirm={() => {
          if (confirmEntry) void startPull(confirmEntry);
        }}
      >
        {confirmEntry && diskFree !== null ? (
          <div className="space-y-1.5 text-footnote">
            <div className="flex items-center justify-between gap-2 border-t-[0.5px] border-border pt-2">
              <span className="text-muted-foreground">Free now</span>
              <span className="font-medium">{formatBytes(diskFree)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Free after the download</span>
              <span className={confirmShort ? "font-medium text-destructive-text" : "font-medium"}>
                {confirmShort ? "Not enough" : formatBytes(Math.max(0, diskFree - confirmSize))}
              </span>
            </div>
            {confirmShort ? (
              <p role="alert" className="mt-2 rounded-control border-hairline bg-status-danger-bg px-3 py-2 text-footnote text-destructive-text">
                {`Needs ${formatBytes(confirmRequired)}, but only ${formatBytes(diskFree)} is free. Free up space, then try again.`}
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );

  return mode === "sheet" ? content : <QueryState query={query}>{content}</QueryState>;
}

/** Kartu "Get Ollama models" di pane Models & keys (25.8, mockup 22.2-f0); tampil hanya bila provider Ollama sudah terhubung. */
export function OllamaCatalogCard({
  registeredIds,
  onModelReady,
  onChooseRole,
}: {
  registeredIds: Set<string>;
  onModelReady: (entry: LocalCatalogModel) => Promise<void> | void;
  onChooseRole: () => void;
}) {
  const { pull } = useLocalPullState();
  const query = useQuery({ queryKey: ["local-models"], queryFn: providersApi.localModels });
  const count = query.data?.models.length ?? 0;
  const diskFree = query.data?.disk_free_bytes ?? null;
  const note = pull?.state === "running" ? "1 downloading" : count ? `${count} in catalog` : undefined;

  return (
    <PaneCard id="ollama-catalog-card" title="Get Ollama models" icon={<ProviderLogo providerId="ollama" />} note={note}>
      <LocalModelCatalog mode="card" registeredIds={registeredIds} onModelReady={onModelReady} onChooseRole={onChooseRole} />
      <p className="border-t-[0.5px] border-border px-3.5 py-2 text-footnote text-muted-foreground">
        {`Downloads go to Ollama's model folder${diskFree != null ? `, ${formatBytes(diskFree)} free` : ""}. Only models in this list can be downloaded here.`}
      </p>
    </PaneCard>
  );
}
