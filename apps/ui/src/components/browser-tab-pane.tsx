import { ArrowLeft, ArrowRight, Lock, RotateCw, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { IconButton } from "@/components/icon-button";
import type { BrowserBounds } from "@/lib/api";
import { describeBrowserError, describeOpenFailure, normalizeAddress } from "@/lib/browser/address";
import { browserVersion, getBrowserState, isBrowserOpened, markBrowserOpened, setBrowserState, subscribeBrowser, unmarkBrowserOpened, wireBrowser } from "@/lib/browser/session";
import { SAFE_NEW_TAB_URL, type WorkspaceTab } from "@/lib/workspace";

/**
 * Overlay Works yang bisa menutupi pane browser. `WebContentsView` adalah view native di atas DOM, jadi selama salah satunya terbuka
 * view disembunyikan (risiko §15.5 no. 9). Tooltip diabaikan agar halaman tidak berkedip tiap kursor lewat.
 */
export const OVERLAY_SELECTOR = [
  '[role="menu"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="listbox"]',
  '[data-radix-popper-content-wrapper]:not(:has([role="tooltip"]))',
].join(",");

const same = (a: BrowserBounds | null, b: BrowserBounds) => a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

function measure(el: HTMLElement): BrowserBounds {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
}

const isWebUrl = (url: string | undefined) => Boolean(url && /^https?:\/\//i.test(url));

/** Tab browser aktif (34.6): bilah alamat + area untuk `WebContentsView` dari proses utama. */
export function BrowserTabPane({ tab }: { tab: WorkspaceTab }) {
  const api = typeof window === "undefined" ? undefined : window.works?.desktop?.browser;
  const hostRef = useRef<HTMLDivElement>(null);
  useSyncExternalStore(subscribeBrowser, browserVersion);
  const state = getBrowserState(tab.id);
  const [draft, setDraft] = useState(tab.url && tab.url !== SAFE_NEW_TAB_URL ? tab.url : "");
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const tabId = tab.id;

  const open = async (url: string) => {
    const host = hostRef.current;
    if (!api || !host) return;
    setProblem(null);
    try {
      markBrowserOpened(tabId);
      setBrowserState(tabId, await api.open({ tabId, url, bounds: measure(host) }));
    } catch (cause) {
      unmarkBrowserOpened(tabId);
      setProblem(describeOpenFailure(cause));
    }
  };

  const go = async (raw: string) => {
    const parsed = normalizeAddress(raw);
    if (!parsed.ok) return setProblem(parsed.error);
    setProblem(null);
    if (!api) return;
    if (!isBrowserOpened(tabId)) return open(parsed.url);
    try {
      setBrowserState(tabId, await api.navigate({ tabId, url: parsed.url }));
    } catch (cause) {
      setProblem(describeOpenFailure(cause));
    }
  };

  // Pasang view saat tab tampil; sembunyikan saat tab tidak aktif / pane dilepas.
  useEffect(() => {
    if (!api) return;
    wireBrowser();
    if (!isBrowserOpened(tabId) && isWebUrl(tab.url)) void open(tab.url as string);
    let raf = 0;
    let last: BrowserBounds | null = null;
    let shown: boolean | null = null;
    const tick = () => {
      const host = hostRef.current;
      if (host && isBrowserOpened(tabId)) {
        const visible = !document.querySelector(OVERLAY_SELECTOR);
        const bounds = measure(host);
        if (!same(last, bounds)) {
          last = bounds;
          void api.setBounds({ tabId, bounds }).catch(() => undefined);
        }
        if (shown !== visible) {
          shown = visible;
          void api.setVisible({ tabId, visible }).catch(() => undefined);
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(raf);
      if (isBrowserOpened(tabId)) void api.setVisible({ tabId, visible: false }).catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open() hanya dipakai sekali saat dipasang
  }, [api, tabId]);

  // Draft mengikuti URL halaman kecuali pengguna sedang mengetik.
  useEffect(() => {
    if (!editing && state?.url) setDraft(state.url);
  }, [state?.url, editing]);

  if (!api) {
    return (
      <div data-browser-pane={tabId} className="flex min-h-0 flex-1 items-center justify-center bg-background p-6 text-center text-callout text-muted-foreground">
        Browser tabs are available in the desktop app only.
      </div>
    );
  }

  const url = state?.url || (isWebUrl(tab.url) ? (tab.url as string) : "");
  const secure = url.startsWith("https://");
  const pageError = describeBrowserError(state?.error);
  const message = problem ?? pageError;
  return (
    <div data-browser-pane={tabId} className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      <div className="flex shrink-0 items-center gap-1 border-b-[0.5px] border-border bg-surface px-2 py-1">
        <IconButton label="Back" size={32} variant="plain" disabled={!state?.canGoBack} onClick={() => void api.back({ tabId })}>
          <ArrowLeft className="icon-md" aria-hidden="true" />
        </IconButton>
        <IconButton label="Forward" size={32} variant="plain" disabled={!state?.canGoForward} onClick={() => void api.forward({ tabId })}>
          <ArrowRight className="icon-md" aria-hidden="true" />
        </IconButton>
        {state?.loading ? (
          <IconButton label="Stop" size={32} variant="plain" onClick={() => void api.stop({ tabId })}>
            <X className="icon-md" aria-hidden="true" />
          </IconButton>
        ) : (
          <IconButton label="Reload" size={32} variant="plain" disabled={!url} onClick={() => void api.reload({ tabId })}>
            <RotateCw className="icon-md" aria-hidden="true" />
          </IconButton>
        )}
        <form
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border-hairline bg-background px-2"
          onSubmit={(event) => {
            event.preventDefault();
            void go(draft);
          }}
        >
          {url ? (
            secure ? (
              <Lock className="icon-sm shrink-0 text-muted-foreground" aria-label="Secure connection (https)" role="img" />
            ) : (
              <TriangleAlert className="icon-sm shrink-0 text-warning" aria-label="Not secure (http)" role="img" />
            )
          ) : null}
          <input
            type="text"
            value={draft}
            spellCheck={false}
            aria-label="Address"
            placeholder="Enter a web address"
            className="h-8 min-w-0 flex-1 bg-transparent text-body text-foreground outline-none placeholder:text-muted-foreground"
            onFocus={(event) => {
              setEditing(true);
              event.currentTarget.select();
            }}
            onBlur={() => setEditing(false)}
            onChange={(event) => setDraft(event.target.value)}
          />
        </form>
      </div>
      {message ? (
        <div role="alert" data-browser-error="" className="shrink-0 border-b-[0.5px] border-border bg-surface px-3 py-2 text-footnote text-destructive-text">
          {message}
        </div>
      ) : null}
      <div ref={hostRef} data-browser-host={tabId} className="flex min-h-0 flex-1 items-center justify-center bg-background">
        {!url ? <p className="max-w-sm px-6 text-center text-callout text-muted-foreground">Enter a web address to start browsing.</p> : null}
      </div>
    </div>
  );
}
