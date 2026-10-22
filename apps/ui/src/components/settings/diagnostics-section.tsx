import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Card } from "@/components/kit";
import { ApiError, apiFetch, apiJson, clearConnection, getConnection, saveConnection, subscribeConnection } from "@/lib/api";

type Health = { status: string; build?: { commit?: string | null } };

function useConnection() {
  const [connection, setConnection] = useState(getConnection);
  useEffect(() => subscribeConnection(() => setConnection(getConnection())), []);
  return connection;
}

/** Status backend dan sambungan (dulu halaman awal). Di aplikasi desktop sambungan diberikan Electron; di browser pengguna mengisi alamat dan token. */
export function DiagnosticsSection() {
  const queryClient = useQueryClient();
  const connection = useConnection();
  const injected = typeof window !== "undefined" && Boolean(window.works?.apiBase);

  const health = useQuery({
    queryKey: ["health", connection.apiBase],
    queryFn: async () => {
      const response = await fetch(`${connection.apiBase}/health`);
      if (!response.ok) throw new ApiError("http", `Health check failed (${response.status})`, response.status);
      return (await response.json()) as Health;
    },
    refetchInterval: 5000,
  });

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
    <div className="flex max-w-xl flex-col gap-4">
      <Card title="Backend status">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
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

      {injected ? (
        <p className="text-sm text-muted-foreground">Connection is provided by the desktop app.</p>
      ) : (
        <Card title="Connection" description="Used when the interface runs in a browser instead of the desktop app.">
          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              Backend address
              <input className="rounded border bg-transparent px-3 py-2" value={base} onChange={(e) => setBase(e.target.value)} inputMode="url" />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Session token (WORKS_API_TOKEN)
              <input className="rounded border bg-transparent px-3 py-2" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
            </label>
            <div className="flex gap-2">
              <button type="submit" className="rounded border px-3 py-2 text-sm">
                Connect
              </button>
              <button
                type="button"
                className="rounded border px-3 py-2 text-sm"
                onClick={() => {
                  clearConnection();
                  setToken("");
                  window.location.reload();
                }}
              >
                Forget
              </button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
