import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Activity } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Badge, FormRow, PaneCard, Row, useAction } from "@/components/kit";
import { BrandLogo } from "@/components/provider-logo";
import { PaneBlock, PaneNote, paneInput } from "@/components/settings/pane-form";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { providersApi } from "@/lib/settings-api";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch, apiJson, clearConnection, getConnection, saveConnection, subscribeConnection } from "@/lib/api";
import { saveCapabilitiesExport, type CapabilitiesExport } from "@/lib/capabilities-export";

type Health = { status: string; build?: { commit?: string | null } };

/** Kartu pane Settings sesuai mockup (`.card`, `.ch`, `.r`): hairline, radius 12, header 13/500, baris 13 dengan garis atas. */
export function SCard({ title, small, action, children, className }: { title: string; small?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("mb-3 rounded-xl border-hairline", className)}>
      <header className="flex items-center gap-2 px-3.5 py-2.5 text-callout font-medium">
        <h2 className="m-0 text-callout font-medium">{title}</h2>
        {small ? <small className="text-footnote font-normal text-muted-foreground">{small}</small> : null}
        {action ? <span className="ml-auto">{action}</span> : null}
      </header>
      {children}
    </section>
  );
}

export function SRow({ children, sub, trailing }: { children?: ReactNode; sub?: ReactNode; trailing?: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 border-t-[0.5px] border-border px-3.5 py-[9px] text-callout">
      {children}
      {sub ? <span className="text-footnote text-muted-foreground">{sub}</span> : null}
      {trailing ? <span className="ml-auto flex items-center gap-2">{trailing}</span> : null}
    </div>
  );
}

/** Developer mode (8.2f): setelan tampilan per perangkat di localStorage, mati bawaan; tanpa migrasi backend. */
const DEV_KEY = "works.developerMode";
const devListeners = new Set<() => void>();
export function readDevMode(): boolean {
  try {
    return window.localStorage.getItem(DEV_KEY) === "1";
  } catch {
    return false;
  }
}
export function setDeveloperMode(on: boolean) {
  try {
    window.localStorage.setItem(DEV_KEY, on ? "1" : "0");
  } catch {
    /* penyimpanan diblokir: saklar tetap tidak berubah */
  }
  for (const listener of devListeners) listener();
}
export function useDeveloperMode(): boolean {
  return useSyncExternalStore(
    (listener) => {
      devListeners.add(listener);
      return () => devListeners.delete(listener);
    },
    readDevMode,
    () => false,
  );
}

export function useConnection() {
  const [connection, setConnection] = useState(getConnection);
  useEffect(() => subscribeConnection(() => setConnection(getConnection())), []);
  return connection;
}

/** Ekspor kemampuan (20.3): skill, server MCP beserta tool-nya, plugin, tool, katalog, dan profil subagen ke satu berkas JSON tanpa nilai rahasia. */
function CapabilitiesCard() {
  const { busy, run } = useAction();
  const [last, setLast] = useState<CapabilitiesExport | null>(null);
  const failed = last ? Object.keys(last.errors) : [];
  return (
    <PaneCard title="Capabilities">
      <PaneNote>Save a list of your skills, connectors and their tools, plugins, tools and subagent profiles to a JSON file, for example to review them or to build subagent profiles. No secret values are included.</PaneNote>
      <PaneBlock className="flex flex-wrap items-center gap-3">
        <Button size={24} type="button" variant="secondary" disabled={busy} onClick={() => run(async () => setLast(await saveCapabilitiesExport()), "Capabilities exported")}>
          Export capabilities…
        </Button>
        {last ? (
          <p className="text-callout text-muted-foreground" data-testid="capabilities-summary">
            {failed.length ? `Saved without: ${failed.join(", ")}.` : "Saved with every section."}
          </p>
        ) : null}
      </PaneBlock>
    </PaneCard>
  );
}

/** Status backend dan sambungan (dulu halaman awal). Di aplikasi desktop sambungan diberikan Electron; di browser pengguna mengisi alamat dan token. */
export function useHealth() {
  const connection = useConnection();
  return useQuery({
    queryKey: ["health", connection.apiBase],
    queryFn: async () => {
      const response = await fetch(`${connection.apiBase}/health`);
      if (!response.ok) throw new ApiError("http", `Health check failed (${response.status})`, response.status);
      return (await response.json()) as Health;
    },
    refetchInterval: 5000,
  });
}

/** Health checks (32.4, M-82): hasil `GET /api/diagnostics` ({id, status, code, data}); teks dibuat di sini. Hanya baca, tanpa perbaikan otomatis. */
type CheckStatus = "ok" | "warn" | "fail";
type HealthCheck = { id: string; status: CheckStatus; code: string; data: Record<string, unknown> };
type Phase = "idle" | "running" | "done" | "error";

const CHECK_LABEL: Record<string, string> = {
  provider_keys: "Provider keys",
  role_routes: "Role routes",
  docker: "Docker",
  tailscale_serve: "Tailscale serve",
  channels: "Channels",
  mcp_pins: "MCP pins",
  db_quick_check: "Database",
  backup_age: "Backups",
  disk_space: "Disk space",
};
const CHECK_ORDER = Object.keys(CHECK_LABEL);
const CHECK_LINK: Record<string, { section: "models" | "remote" | "access" | "data" | "developer"; label: string; devOnly?: boolean }> = {
  provider_keys: { section: "models", label: "Models & keys" },
  role_routes: { section: "models", label: "Models & keys" },
  docker: { section: "developer", label: "Developer", devOnly: true },
  tailscale_serve: { section: "remote", label: "Remote" },
  channels: { section: "remote", label: "Remote" },
  mcp_pins: { section: "access", label: "Access" },
  db_quick_check: { section: "data", label: "Data & backups" },
  backup_age: { section: "data", label: "Data & backups" },
  disk_space: { section: "data", label: "Data & backups" },
};
const STATUS_RANK: Record<CheckStatus, number> = { fail: 0, warn: 1, ok: 2 };
const STATUS_BADGE: Record<CheckStatus, { tone: "good" | "warn" | "bad"; label: string }> = { ok: { tone: "good", label: "OK" }, warn: { tone: "warn", label: "Warning" }, fail: { tone: "bad", label: "Failed" } };

const num = (value: unknown) => (typeof value === "number" ? value : 0);
const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function healthCheckText(check: HealthCheck): string {
  const d = check.data;
  switch (`${check.id}:${check.code}`) {
    case "provider_keys:none": return "No provider is enabled.";
    case "provider_keys:all_ok": return "Every enabled provider accepted its key.";
    case "provider_keys:key_problem": {
      const bad = (Array.isArray(d.providers) ? d.providers : []).filter((p): p is { provider_id: string; result: string } => Boolean(p) && ["key_rejected", "no_key"].includes((p as { result?: string }).result ?? ""));
      return `Key problem: ${bad.map((p) => `${p.provider_id} (${p.result === "no_key" ? "no key" : "rejected"})`).join(", ") || "see Models & keys"}.`;
    }
    case "provider_keys:unreachable": return "Some providers could not be reached.";
    case "role_routes:none": return "No roles are set up.";
    case "role_routes:all_ok": return "All roles point to an enabled model.";
    case "role_routes:role_degraded": return `Some models of ${list(d.degraded).join(", ")} sit on a disabled provider.`;
    case "role_routes:role_unroutable": return `No usable model for ${list(d.broken).join(", ")}.`;
    case "docker:available": return "Docker is running.";
    case "docker:not_installed": return "Docker is not installed. Sandboxed tools are unavailable.";
    case "docker:not_running": return "Docker is not running. Sandboxed tools are unavailable.";
    case "tailscale_serve:remote_off": return "Remote access is off.";
    case "tailscale_serve:serving": return "Tailscale is serving the remote listener.";
    case "tailscale_serve:not_serving": return "Tailscale is not serving the remote listener yet.";
    case "tailscale_serve:not_installed": return "Tailscale is not installed, but Remote is on.";
    case "tailscale_serve:not_ready": return "Tailscale did not answer. Is it signed in?";
    case "channels:none": return "No chat channel is on.";
    case "channels:all_ok": return "Every channel that is on is connected.";
    case "channels:channel_down": return `Not connected: ${["telegram", "whatsapp"].filter((k) => ["error", "stopped"].includes(String(d[k]))).join(", ")}.`;
    case "mcp_pins:none": return "No approved connectors.";
    case "mcp_pins:all_ok": return `${plural(num(d.servers), "server matches its pin", "servers match their pins")}.`;
    case "mcp_pins:reapproval_needed": return `Changed since approval: ${list(d.reapproval).join(", ")}.`;
    case "db_quick_check:ok": return "Quick check passed (read-only connection).";
    case "db_quick_check:corrupt": return `Quick check found ${plural(num(d.problems), "problem", "problems")}. Back up, then restore.`;
    case "backup_age:none": return "There is no backup yet.";
    case "backup_age:recent": return `Last backup is ${plural(num(d.age_days), "day", "days")} old.`;
    case "backup_age:stale": return `Last backup is ${plural(num(d.age_days), "day", "days")} old (limit ${num(d.limit_days)}).`;
    case "disk_space:low":
    case "disk_space:enough": return `${(num(d.free_bytes) / 1024 ** 3).toFixed(1)} GB free.`;
  }
  if (check.code === "timeout") return `Timed out after ${num(d.seconds)} s. Other checks were not held up.`;
  return "This check could not finish.";
}

function CheckIcon({ id }: { id: string }) {
  const brand = id === "tailscale_serve" ? "tailscale" : id;
  return <BrandLogo name={brand} fallback={<Activity aria-hidden="true" className="icon-md shrink-0 text-muted-foreground" />} />;
}

function HealthChecksCard({ devMode }: { devMode: boolean }) {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>("idle");
  const [checks, setChecks] = useState<HealthCheck[]>([]);
  async function run() {
    setPhase("running");
    try {
      setChecks((await apiJson<{ checks: HealthCheck[] }>("/api/diagnostics")).checks);
      setPhase("done");
    } catch {
      setPhase("error");
    }
  }
  const rows = phase === "done" ? [...checks].sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || CHECK_ORDER.indexOf(a.id) - CHECK_ORDER.indexOf(b.id)) : CHECK_ORDER.map((id) => ({ id, status: "ok" as CheckStatus, code: "", data: {} }));
  const failed = checks.filter((c) => c.status === "fail").length;
  const warned = checks.filter((c) => c.status === "warn").length;
  const summary =
    phase === "running" ? `Running ${CHECK_ORDER.length} checks…` : phase === "error" ? "Could not run the checks." : phase === "done" ? (failed || warned ? `${failed} failed, ${warned} ${warned === 1 ? "warning" : "warnings"}, ${checks.length - failed - warned} ok` : `All ${checks.length} ok`) : "Read-only. Nothing is changed or fixed for you.";
  return (
    <PaneCard
      title="Health checks"
      note={summary}
      actions={
        <Button size={24} type="button" variant={phase === "idle" ? "primary" : "secondary"} disabled={phase === "running"} onClick={() => void run()}>
          {phase === "running" ? "Running…" : phase === "idle" ? "Run checks" : "Run again"}
        </Button>
      }
    >
      <PaneNote>Checks run side by side, each with its own time limit. No secrets are shown.</PaneNote>
      <div data-testid="health-checks" aria-busy={phase === "running"}>
        {rows.map((check) => {
          const link = CHECK_LINK[check.id];
          const badge = STATUS_BADGE[check.status];
          return (
            <Row key={check.id} icon={<CheckIcon id={check.id} />} label={CHECK_LABEL[check.id] ?? check.id} description={phase === "done" ? healthCheckText(check) : phase === "running" ? "Checking…" : "Not run yet."}>
              {phase === "done" ? <Badge tone={badge.tone}>{badge.label}</Badge> : <Badge>{phase === "running" ? "Running" : "Not run"}</Badge>}
              {phase === "done" && link && (!link.devOnly || devMode) ? (
                <Button size={24} type="button" variant="plain" className="text-accent-link" onClick={() => void navigate({ to: "/settings", search: { section: link.section } })}>
                  {`Open ${link.label}`}
                </Button>
              ) : null}
            </Row>
          );
        })}
      </div>
    </PaneCard>
  );
}

export function DiagnosticsSection() {
  const queryClient = useQueryClient();
  const connection = useConnection();
  const injected = typeof window !== "undefined" && Boolean(window.works?.apiBase);
  const health = useHealth();
  const devMode = useDeveloperMode();
  // Tautan section=developer saat Developer mode mati membuka pane ini; kartu saklar disorot.
  const wantsDeveloper = useSearch({ strict: false }).section === "developer" && !devMode;
  const providers = useQuery({ queryKey: ["providers"], queryFn: providersApi.list, enabled: health.isSuccess });
  // Backend tidak punya uji jangkauan penyedia: "siap" = aktif dan berkunci atau beralamat sendiri.
  const ready = (providers.data ?? []).filter((p) => p.enabled && (p.has_key || p.base_url)).length;
  const version = typeof window !== "undefined" ? window.works?.desktop?.version : undefined;

  const access = useQuery({
    queryKey: ["access", connection.apiBase, connection.token],
    enabled: health.isSuccess && devMode,
    queryFn: async () => {
      await apiFetch("/");
      return apiJson<{ providers: unknown[] }>("/api/providers");
    },
  });

  const [base, setBase] = useState(connection.apiBase);
  const [token, setToken] = useState(connection.token ?? "");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    saveConnection({ apiBase: base.trim(), token: token.trim() || null });
    void queryClient.invalidateQueries();
    window.location.reload(); // alamat/token dibaca saat modul chat dimuat
  }

  const backend = health.isSuccess ? "online" : health.isPending ? "checking" : "offline";
  const tokenState = !health.isSuccess
    ? "unknown"
    : access.isSuccess
      ? "accepted"
      : access.error instanceof ApiError && access.error.kind === "unauthorized"
        ? "rejected"
        : access.isPending
          ? "checking"
          : "error";

  return (
    <div className="flex max-w-xl flex-col">
      <SCard title="Status">
        <SRow sub={health.isSuccess && version ? `version ${version}` : undefined}>
          <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", health.isSuccess ? "bg-status-success-text" : "bg-status-danger-text")} />
          {health.isSuccess ? "Works is running" : health.isPending ? "Checking Works…" : "Works is not responding"}
        </SRow>
        {health.isSuccess && providers.isSuccess ? (
          <SRow>
            <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", ready > 0 ? "bg-status-success-text" : "bg-status-warning-text")} />
            {`${ready} ${ready === 1 ? "provider" : "providers"} ready`}
          </SRow>
        ) : null}
      </SCard>
      <SCard title="Developer mode" action={<Switch aria-label="Developer mode" checked={devMode} onCheckedChange={setDeveloperMode} />} className={wantsDeveloper ? "ring-2 ring-ring" : undefined}>
        <p className="m-0 border-t-[0.5px] border-border px-3.5 py-[9px] text-footnote text-muted-foreground">
          Shows tools for building Works itself: tool authoring, MCP server token, audit log, compression preview, and build details. Off by default.
        </p>
      </SCard>
      <div className="flex flex-col gap-3">
      <PaneCard title="Backend status">
        <Row label="Backend">
          <span data-testid="backend-state" className="text-muted-foreground">{backend}</span>
        </Row>
        {devMode ? (
          <>
            <Row label="Address">
              <span className="break-all text-muted-foreground">{connection.apiBase}</span>
            </Row>
            <Row label="Session token">
              <span data-testid="token-state" className="text-muted-foreground">{tokenState}</span>
            </Row>
          </>
        ) : null}
        {health.data?.build?.commit ? (
          <Row label="Build">
            <span className="text-muted-foreground">{health.data.build.commit.slice(0, 7)}</span>
          </Row>
        ) : null}
      </PaneCard>

      <HealthChecksCard devMode={devMode} />

      <CapabilitiesCard />

      {!devMode ? (
        <p className="px-1 text-callout text-muted-foreground">Connection details are shown when Developer mode is on.</p>
      ) : injected ? (
        <p className="px-1 text-callout text-muted-foreground">Connection is provided by the desktop app.</p>
      ) : (
        <PaneCard title="Connection">
          <PaneNote>Used when the interface runs in a browser instead of the desktop app.</PaneNote>
          <form onSubmit={onSubmit}>
            <FormRow label="Backend address" htmlFor="diag-base">
              <input id="diag-base" className={paneInput} value={base} onChange={(e) => setBase(e.target.value)} inputMode="url" />
            </FormRow>
            <FormRow label="Session token (WORKS_API_TOKEN)" htmlFor="diag-token">
              <input id="diag-token" className={paneInput} type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
            </FormRow>
            <PaneBlock className="flex gap-2">
              <Button size={24} type="submit" variant="secondary">
                Connect
              </Button>
              <Button size={24}
                type="button"
                variant="secondary"
                onClick={() => {
                  clearConnection();
                  setToken("");
                  window.location.reload();
                }}
              >
                Forget
              </Button>
            </PaneBlock>
          </form>
        </PaneCard>
      )}
      </div>
    </div>
  );
}
