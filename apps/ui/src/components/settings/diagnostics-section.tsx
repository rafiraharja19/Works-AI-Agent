import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Card, useAction } from "@/components/kit";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { providersApi } from "@/lib/settings-api";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch, apiJson, clearConnection, getConnection, saveConnection, subscribeConnection } from "@/lib/api";
import { saveCapabilitiesExport, type CapabilitiesExport } from "@/lib/capabilities-export";
import { UnstyledButton } from "@/components/ui/unstyled";

type Health = { status: string; build?: { commit?: string | null } };

/** Kartu pane Settings sesuai mockup (`.card`, `.ch`, `.r`): hairline, radius 12, header 13/500, baris 13 dengan garis atas. */
export function SCard({ title, small, action, children, className }: { title: string; small?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("mb-3 rounded-xl border-[0.5px] border-border", className)}>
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
function readDevMode(): boolean {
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
    <Card title="Capabilities" description="Save a list of your skills, MCP servers and their tools, plugins, tools and subagent profiles to a JSON file, for example to review them or to build subagent profiles. No secret values are included.">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" disabled={busy} onClick={() => run(async () => setLast(await saveCapabilitiesExport()), "Capabilities exported")}>
          Export capabilities…
        </Button>
        {last ? (
          <p className="text-body text-muted-foreground" data-testid="capabilities-summary">
            {failed.length ? `Saved without: ${failed.join(", ")}.` : "Saved with every section."}
          </p>
        ) : null}
      </div>
    </Card>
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
    enabled: health.isSuccess,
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
      <div className="flex flex-col gap-4">
      <Card title="Backend status">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-body">
          <dt className="text-muted-foreground">Backend</dt>
          <dd data-testid="backend-state">{backend}</dd>
          <dt className="text-muted-foreground">Address</dt>
          <dd className="break-all">{connection.apiBase}</dd>
          <dt className="text-muted-foreground">Session token</dt>
          <dd data-testid="token-state">{tokenState}</dd>
          {health.data?.build?.commit ? (
            <>
              <dt className="text-muted-foreground">Build</dt>
              <dd>{health.data.build.commit.slice(0, 7)}</dd>
            </>
          ) : null}
        </dl>
      </Card>

      <CapabilitiesCard />

      {injected ? (
        <p className="text-body text-muted-foreground">Connection is provided by the desktop app.</p>
      ) : (
        <Card title="Connection" description="Used when the interface runs in a browser instead of the desktop app.">
          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-body">
              Backend address
              <input className="rounded border bg-transparent px-3 py-2" value={base} onChange={(e) => setBase(e.target.value)} inputMode="url" />
            </label>
            <label className="flex flex-col gap-1 text-body">
              Session token (WORKS_API_TOKEN)
              <input className="rounded border bg-transparent px-3 py-2" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
            </label>
            <div className="flex gap-2">
              <UnstyledButton type="submit" className="rounded border px-3 py-2 text-body">
                Connect
              </UnstyledButton>
              <UnstyledButton
                type="button"
                className="rounded border px-3 py-2 text-body"
                onClick={() => {
                  clearConnection();
                  setToken("");
                  window.location.reload();
                }}
              >
                Forget
              </UnstyledButton>
            </div>
          </form>
        </Card>
      )}
      </div>
    </div>
  );
}
