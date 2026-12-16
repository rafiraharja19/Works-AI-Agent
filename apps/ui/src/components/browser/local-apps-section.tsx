import { ChevronDown, ChevronRight, Globe } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import type { LocalAppsResult } from "@/lib/api";
import { getLocalAppsEnabled, LOCAL_APPS_INTERVAL_MS, nextLocalAppsInterval } from "@/lib/local-apps";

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
    <div data-local-apps="" className="mt-2 space-y-1 border-t-hairline pt-2">
      {result.apps.length === 0 ? (
        <p data-local-apps-empty="" className="text-callout text-muted-foreground">No local apps running from this workspace.</p>
      ) : (
        <ul className="space-y-1">
          {result.apps.map((app) => (
            <li key={app.id} data-local-app={app.port} className="flex items-center gap-2 rounded-lg hover:bg-surface-2">
              <UnstyledButton
                type="button"
                aria-label={`Open ${app.title || app.name} on port ${app.port}`}
                className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left"
                onClick={() => onOpen(app.url)}
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-lg border-hairline bg-surface-2">
                  {app.favicon ? <img src={app.favicon} alt="" className="size-6" /> : <Globe className="icon-md text-muted-foreground" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span data-local-app-title="" className="min-w-0 truncate text-callout font-medium text-foreground">{app.title || app.name}</span>
                    <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success" />
                  </span>
                  <span className="block truncate text-caption text-muted-foreground"><span>{app.url.replace(/^https?:\/\//, "")}</span> · {app.name}</span>
                </span>
              </UnstyledButton>
              <Button variant="destructive" size={24} className="mr-2" aria-label={`Stop ${app.name} on port ${app.port}`} onClick={() => void stop(app.id)}>Stop</Button>
            </li>
          ))}
        </ul>
      )}
      {message ? <p role="alert" className="text-footnote text-destructive-text">{message}</p> : null}
      {result.others.length > 0 ? (
        <div data-local-others="">
          <UnstyledButton
            type="button"
            aria-expanded={expanded}
            className="flex min-h-8 items-center gap-1 rounded-md px-2 text-footnote text-muted-foreground hover:bg-surface-2"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <ChevronDown className="icon-sm" aria-hidden="true" /> : <ChevronRight className="icon-sm" aria-hidden="true" />}
            {result.others.length} running in other workspaces
          </UnstyledButton>
          {expanded ? (
            <ul className="space-y-0.5 pl-6 text-caption text-muted-foreground">
              {result.others.map((other) => (
                <li key={`${other.name}:${other.port}`}>{other.name} · port {other.port}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
