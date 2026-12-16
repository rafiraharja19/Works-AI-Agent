import { ArrowUpRight, ChevronRight, Globe } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import type { LocalAppsResult } from "@/lib/api";
import { cn } from "@/lib/utils";
import { getLocalAppsEnabled, LOCAL_APPS_INTERVAL_MS, nextLocalAppsInterval } from "@/lib/local-apps";

// Rows adapted from Orca (stablyai/orca, MIT, Copyright (c) 2026 Lovecast Inc.): browser-new-tab-row.tsx, browser-new-tab-server-row.tsx, browser-new-tab-workspace-card.tsx.
/** Aplikasi lokal (34.7b) di bagian This workspace. Memindai hanya saat halaman terlihat dan setelan aktif; mundur eksponensial saat gagal. Judul = teks biasa (tidak tepercaya). */
export function LocalAppsList({ onOpen }: { onOpen: (url: string) => void }) {
  const api = window.works?.desktop?.localApps;
  const enabled = Boolean(api) && getLocalAppsEnabled();
  const [result, setResult] = useState<LocalAppsResult | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const interval = useRef(LOCAL_APPS_INTERVAL_MS);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    if (!api || document.visibilityState === "hidden") return false;
    try {
      setResult(await api.list());
      return true;
    } catch {
      return false;
    }
  }, [api]);

  useEffect(() => {
    if (!enabled) return undefined;
    let stopped = false;
    const tick = async () => {
      const ok = document.visibilityState === "hidden" ? true : await refresh();
      interval.current = nextLocalAppsInterval(interval.current, !ok);
      if (!stopped) timer.current = setTimeout(() => void tick(), interval.current);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        if (timer.current) clearTimeout(timer.current);
        void tick();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    void tick();
    return () => {
      stopped = true;
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled, refresh]);

  if (!enabled || !result || !result.supported || !result.enabled) return null;
  const stop = async (id: string) => {
    setMessage(null);
    try {
      const outcome = await api?.stop(id);
      if (outcome && !outcome.ok && !outcome.cancelled) setMessage(outcome.reason ?? "Could not stop the app.");
    } catch {
      setMessage("Could not stop the app.");
    }
    await refresh();
  };

  return (
    <div data-local-apps="" className="flex flex-col gap-1.5">
      {result.apps.length === 0 ? (
        <p data-local-apps-empty="" className="px-2 text-footnote text-muted-foreground">No local apps running from this workspace.</p>
      ) : (
        <ul className="flex flex-col gap-0.5 rounded-2xl border border-border bg-card p-1.5">
          {result.apps.map((app) => (
            <li key={app.id} data-local-app={app.port} className="flex items-center gap-2">
              <UnstyledButton
                type="button"
                aria-label={`Open ${app.title || app.name} on port ${app.port}`}
                className="group/row flex w-full min-w-0 items-center gap-3.5 rounded-xl px-3 py-2.5 text-left outline-none hover:bg-surface-2 focus-visible:bg-surface-2"
                onClick={() => onOpen(app.url)}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 group-hover/row:bg-background group-focus-visible/row:bg-background">
                  {app.favicon ? <img src={app.favicon} alt="" className="size-5" /> : <Globe className="icon-md text-muted-foreground" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span data-local-app-title="" className="block truncate text-body text-foreground">{app.title || app.name}</span>
                  <span className="block truncate text-footnote text-muted-foreground">
                    <span aria-hidden="true" className="mr-1.5 inline-block size-1.5 rounded-full bg-success align-middle" />
                    <span className="font-mono">{app.url.replace(/^https?:\/\//, "")}</span> · {app.name}
                  </span>
                </span>
                <ArrowUpRight className="icon-md shrink-0 text-muted-foreground opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100" aria-hidden="true" />
              </UnstyledButton>
              {/* Works-only: Stop (34.7b) with native confirmation in main. Orca has no equivalent. */}
              <Button variant="destructive" size={24} className="mr-2 shrink-0" aria-label={`Stop ${app.name} on port ${app.port}`} onClick={() => void stop(app.id)}>Stop</Button>
            </li>
          ))}
        </ul>
      )}
      {message ? <p role="alert" className="px-2 text-footnote text-destructive-text">{message}</p> : null}
      {result.others.length > 0 ? (
        <div data-local-others="" className="flex flex-col gap-1.5">
          <UnstyledButton
            type="button"
            aria-expanded={expanded}
            className="flex w-fit items-center gap-1.5 rounded-md px-2 py-1 text-footnote text-muted-foreground outline-none hover:text-foreground"
            onClick={() => setExpanded(!expanded)}
          >
            {result.others.length} running in other workspaces
            <ChevronRight className={cn("icon-sm transition-transform duration-(--duration-fast) motion-reduce:transition-none", expanded && "rotate-90")} aria-hidden="true" />
          </UnstyledButton>
          {expanded ? (
            <ul className="flex flex-col gap-px">
              {result.others.map((other) => (
                <li key={`${other.name}:${other.port}`} className="flex items-center gap-3.5 rounded-xl px-3 py-1.5 text-footnote text-muted-foreground">
                  {other.name} · port {other.port}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
