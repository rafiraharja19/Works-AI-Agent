import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Globe, Lock, MousePointer2, RotateCw, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AgentBanner } from "@/components/browser/agent-banner";
import { BrowserMenu } from "@/components/browser/browser-menu";
import { ClearDataDialog } from "@/components/browser/clear-data-dialog";
import { ImportDataDialog } from "@/components/browser/import-data-dialog";
import { FindBar } from "@/components/browser/find-bar";
import { HistoryPanel } from "@/components/browser/history-panel";
import { NewTabPage } from "@/components/browser/new-tab-page";
import { IconButton } from "@/components/icon-button";
import { DrawOnScreenshot } from "@/components/side-chat-draw";
import { pinsFromOps, setAnnotation } from "@/lib/image-pins";
import type { BrowserBounds } from "@/lib/api";
import { browserActivityApi } from "@/lib/browser-activity";
import { notify } from "@/lib/notify";
import { dataUrlToFile, drawAttachment, findTargetSideChat, getPageTools, grabAttachment, sendToSideChat, setPageTools, subscribeWebAttachments, webAttachmentVersion } from "@/lib/browser/web-attachment";
import { useWorkspaceLayout } from "@/lib/workspace/store";
import { describeBrowserError, describeOpenFailure, normalizeAddress } from "@/lib/browser/address";
import { canNavBack, canNavForward, planNav, type NavDirection } from "@/lib/browser/nav";
import { browserVersion, getAgentControl, getBrowserState, getHomeNav, isAgentTab, isBrowserOpened, markBrowserOpened, setBrowserState, setHomeNav, subscribeBrowser, unmarkBrowserOpened, wireBrowser } from "@/lib/browser/session";
import { SAFE_NEW_TAB_URL, type WorkspaceTab } from "@/lib/workspace";

/**
 * Overlay Works yang bisa menutupi pane browser. `WebContentsView` adalah view native di atas DOM, jadi selama salah satunya terbuka
 * view disembunyikan (risiko §15.5 no. 9) dan diganti cuplikan beku halaman (34.17b). Tooltip diabaikan agar halaman tidak berkedip tiap kursor lewat.
 */
export const OVERLAY_SELECTOR = [
  '[role="menu"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[role="listbox"]',
  "[data-zoom-indicator]",
  '[data-radix-popper-content-wrapper]:not(:has([role="tooltip"]))',
].join(",");

const same = (a: BrowserBounds | null, b: BrowserBounds) => a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

function measure(el: HTMLElement): BrowserBounds {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height }; // dibulatkan di proses utama setelah dikali zoom
}

const isWebUrl = (url: string | undefined) => Boolean(url && /^https?:\/\//i.test(url));

/** Tab browser aktif (34.6): bilah alamat + area untuk `WebContentsView` dari proses utama. */
export function BrowserTabPane({ tab }: { tab: WorkspaceTab }) {
  const api = typeof window === "undefined" ? undefined : window.works?.desktop?.browser;
  const hostRef = useRef<HTMLDivElement>(null);
  useSyncExternalStore(subscribeBrowser, browserVersion);
  const state = getBrowserState(tab.id);
  const home = getHomeNav(tab.id);
  const atHomeRef = useRef(false);
  atHomeRef.current = home.atHome;
  const lastNav = useRef({ at: 0, direction: "" });
  const [draft, setDraft] = useState(tab.url && tab.url !== SAFE_NEW_TAB_URL ? tab.url : "");
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const tabId = tab.id;
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState("");
  const [findResult, setFindResult] = useState({ active: 0, matches: 0 });
  const [historyOpen, setHistoryOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // 34.17b: cuplikan beku halaman yang tampil di bawah pop up selama view native disembunyikan (hanya di memori, tidak ke disk/backend).
  const [frozen, setFrozen] = useState<string | null>(null);
  useSyncExternalStore(subscribeWebAttachments, webAttachmentVersion);
  const { grabbing, drawing } = getPageTools(tab.id);
  const setGrabbing = useCallback((value: boolean) => setPageTools(tab.id, { grabbing: value }), [tab.id]);
  const setDrawing = (value: { url: string; dataUrl: string } | null) => setPageTools(tab.id, { drawing: value });
  const layout = useWorkspaceLayout();
  const canAttach = findTargetSideChat(layout) !== null;
  const navigate = useNavigate();
  const agentTab = isAgentTab(tab.id);
  const agentState = agentTab ? getAgentControl(tab.id) : "idle";

  // 34.9d: Stop melepas sewa di proses main, lalu menghentikan sesi browser backend (jalur tombol Stop yang sudah ada).
  const stopAgent = async () => {
    try {
      await api?.agentStop({ tabId });
      await browserActivityApi.stop();
    } catch (cause) {
      notify.error("Could not stop control of this tab.", { cause });
    }
  };
  const continueAgent = () => void api?.agentResume({ tabId }).catch((cause) => notify.error("Could not continue.", { cause }));

  const open = async (url: string, fromHome = false) => {
    const host = hostRef.current;
    if (!api || !host) return;
    setProblem(null);
    try {
      markBrowserOpened(tabId);
      setBrowserState(tabId, await api.open({ tabId, url, bounds: measure(host) }));
      if (fromHome) setHomeNav(tabId, { homeOrigin: true, atHome: false });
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
    if (!isBrowserOpened(tabId)) return open(parsed.url, true);
    if (atHomeRef.current) setHomeNav(tabId, { atHome: false });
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
    let seq = 0;
    const nextPaint = () => new Promise<void>((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
    // Gambar dipasang dan dicat dulu, baru view native disembunyikan, agar tidak berkedip. `seq` membatalkan bila overlay hilang di tengah jalan.
    const hide = async (freeze: boolean) => {
      const mine = ++seq;
      if (freeze) {
        const shot = await api.freeze({ tabId }).catch(() => null);
        if (mine !== seq) return;
        if (shot) {
          setFrozen(shot);
          await nextPaint();
          if (mine !== seq) return;
        }
      }
      void api.setVisible({ tabId, visible: false }).catch(() => undefined);
    };
    const reveal = () => {
      seq++;
      void api.setVisible({ tabId, visible: true }).catch(() => undefined);
      setFrozen(null);
    };
    const tick = () => {
      const host = hostRef.current;
      if (host && isBrowserOpened(tabId)) {
        const overlay = Boolean(document.querySelector(OVERLAY_SELECTOR));
        const visible = !overlay && !atHomeRef.current;
        const bounds = measure(host);
        if (!same(last, bounds)) {
          last = bounds;
          void api.setBounds({ tabId, bounds }).catch(() => undefined);
        }
        if (shown !== visible) {
          shown = visible;
          if (visible) reveal();
          else void hide(overlay);
        }
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => {
      seq++;
      window.cancelAnimationFrame(raf);
      if (isBrowserOpened(tabId)) void api.setVisible({ tabId, visible: false }).catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open() hanya dipakai sekali saat dipasang
  }, [api, tabId]);

  // Hasil Grab (34.9): hanya dari main untuk tab ini; dikirim ke composer side chat, tidak ke model sebelum pengguna menekan Send.
  useEffect(
    () =>
      api?.onGrab((id, result) => {
        if (id !== tabId) return;
        setGrabbing(false);
        if (result.cancelled) return;
        if (!sendToSideChat(grabAttachment(result))) setProblem("Open a side chat first.");
      }),
    [api, tabId, setGrabbing],
  );
  const grab = () => {
    if (!hasView || !canAttach) return;
    setProblem(null);
    if (grabbing) return void api?.grabCancel({ tabId }).catch(() => undefined);
    setGrabbing(true);
    void api?.grabStart({ tabId }).catch((cause) => {
      setGrabbing(false);
      setProblem(describeOpenFailure(cause));
    });
  };
  const draw = async () => {
    if (!hasView || !canAttach) return;
    setProblem(null);
    try {
      const shot = await api?.capture({ tabId });
      if (shot) setDrawing({ url: shot.url, dataUrl: shot.dataUrl });
    } catch (cause) {
      setProblem(describeOpenFailure(cause));
    }
  };

  // Mouse 4/5 dan app-command (Windows) dari jendela Works; hanya pane yang sedang tampil yang bereaksi, tab lain tidak terpengaruh.
  useEffect(() => {
    if (!api) return;
    const visible = () => Boolean(hostRef.current?.offsetParent);
    const onMouse = (event: MouseEvent) => {
      if ((event.button !== 3 && event.button !== 4) || !visible()) return;
      event.preventDefault();
      stepRef.current(event.button === 3 ? "back" : "forward");
    };
    window.addEventListener("mouseup", onMouse);
    const off = api.onNav?.((id, direction) => (id === tabId || (id === null && visible())) && stepRef.current(direction));
    return () => {
      window.removeEventListener("mouseup", onMouse);
      off?.();
    };
  }, [api, tabId]);

  useEffect(() => api?.onFind((id, result) => id === tabId && setFindResult(result)), [api, tabId]);

  const hasView = Boolean(state?.url) && isBrowserOpened(tabId) && !home.atHome;
  const closeFind = () => {
    setFindOpen(false);
    setFindText("");
    setFindResult({ active: 0, matches: 0 });
    void api?.stopFind({ tabId }).catch(() => undefined);
  };
  const search = (text: string, forward = true, findNext = false) => {
    setFindText(text);
    if (!text) return (setFindResult({ active: 0, matches: 0 }), void api?.stopFind({ tabId }).catch(() => undefined));
    void api?.find({ tabId, text, forward, findNext }).catch(() => undefined);
  };
  const visit = (url: string) => {
    if (!isBrowserOpened(tabId)) return void open(url, true);
    setHomeNav(tabId, { atHome: false });
    void api?.navigate({ tabId, url }).then((next) => setBrowserState(tabId, next)).catch((cause) => setProblem(describeOpenFailure(cause)));
  };

  // Back/forward (tombol, Alt+←/→, mouse 4/5): halaman awal = entri pertama riwayat (lihat lib/browser/nav.ts).
  const step = (direction: NavDirection) => {
    if (!api || !isBrowserOpened(tabId)) return;
    const action = planNav(direction, getHomeNav(tabId), { canGoBack: Boolean(state?.canGoBack), canGoForward: Boolean(state?.canGoForward) });
    if (action === "history-back") void api.back({ tabId });
    else if (action === "history-forward") void api.forward({ tabId });
    else if (action === "show-home") setHomeNav(tabId, { atHome: true });
    else if (action === "leave-home") setHomeNav(tabId, { atHome: false });
  };
  // Mouse samping bisa tiba lewat dua jalur (mouseup DOM dan app-command Windows); satu tekan = satu langkah.
  const stepOnce = (direction: NavDirection, dedupe = true) => {
    const now = Date.now();
    if (dedupe && lastNav.current.direction === direction && now - lastNav.current.at < 250) return;
    lastNav.current = { at: now, direction };
    step(direction);
  };
  const stepRef = useRef(stepOnce);
  stepRef.current = stepOnce;

  // Pintasan 34.7 (Ctrl+F/Ctrl+H/Ctrl+Shift+R/F12); dari view web diteruskan main sebagai Ctrl+tombol ke jendela Works. Esc menutup Find.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const ctrl = event.ctrlKey && !event.altKey && !event.metaKey;
      if (event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey && (event.key === "ArrowLeft" || event.key === "ArrowRight") && hostRef.current?.offsetParent) {
        event.preventDefault();
        stepRef.current(event.key === "ArrowLeft" ? "back" : "forward", false);
      } else if (ctrl && !event.shiftKey && key === "h") {
        event.preventDefault();
        setHistoryOpen(true);
      } else if (ctrl && !event.shiftKey && key === "f" && hasView) {
        event.preventDefault();
        setFindOpen(true);
      } else if (ctrl && event.shiftKey && key === "r" && hasView) {
        event.preventDefault();
        void api?.hardReload({ tabId });
      } else if (event.key === "F12" && hasView && !event.ctrlKey && !event.shiftKey) {
        event.preventDefault();
        void api?.devtools({ tabId });
      } else if (ctrl && event.shiftKey && key === "c" && hasView) {
        event.preventDefault();
        grab();
      } else if (event.key === "Escape" && grabbing) {
        void api?.grabCancel({ tabId }).catch(() => undefined);
        setGrabbing(false);
      } else if (event.key === "Escape" && findOpen) closeFind();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- closeFind memakai tabId/api yang sama
  }, [api, tabId, hasView, findOpen, grabbing, canAttach]);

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

  const view = { canGoBack: Boolean(state?.canGoBack), canGoForward: Boolean(state?.canGoForward) };
  const url = state?.url || (isWebUrl(tab.url) ? (tab.url as string) : "");
  const secure = url.startsWith("https://");
  const pageError = describeBrowserError(state?.error);
  const message = problem ?? pageError;
  return (
    <div data-browser-pane={tabId} className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
      {/* Toolbar meniru Orca (stablyai/orca, MIT, Lovecast Inc.): nav ghost kecil, kolom alamat pil dengan globe, Grab, menu ⋯. */}
      <div data-browser-toolbar="" className="flex shrink-0 items-center gap-1 border-b-[0.5px] border-border bg-surface px-2 py-1">
        <IconButton label="Back" size={28} variant="plain" disabled={!canNavBack(home, view)} onClick={() => step("back")}>
          <ArrowLeft aria-hidden="true" />
        </IconButton>
        <IconButton label="Forward" size={28} variant="plain" disabled={!canNavForward(home, view)} onClick={() => step("forward")}>
          <ArrowRight aria-hidden="true" />
        </IconButton>
        {state?.loading ? (
          <IconButton label="Stop" size={28} variant="plain" data-browser-loading="" onClick={() => void api.stop({ tabId })}>
            <X aria-hidden="true" />
          </IconButton>
        ) : (
          <IconButton label="Reload" size={28} variant="plain" disabled={!url || home.atHome} onClick={() => void api.reload({ tabId })}>
            <RotateCw aria-hidden="true" />
          </IconButton>
        )}
        <form
          data-browser-address=""
          className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border-hairline bg-background px-2 focus-within:border-accent"
          onSubmit={(event) => {
            event.preventDefault();
            void go(draft);
          }}
        >
          {url && secure ? (
            <Lock className="icon-sm shrink-0 text-muted-foreground" aria-label="Secure connection (https)" role="img" />
          ) : url ? (
            <TriangleAlert className="icon-sm shrink-0 text-warning" aria-label="Not secure (http)" role="img" />
          ) : (
            <Globe className="icon-sm shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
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
        <IconButton
          label={!canAttach ? "Grab page element (open a side chat first)" : grabbing ? "Cancel grabbing (Esc)" : "Grab page element (Ctrl+Shift+C)"}
          size={28}
          variant="plain"
          disabled={!hasView || !canAttach}
          aria-pressed={grabbing}
          data-browser-grab=""
          onClick={grab}
        >
          <MousePointer2 aria-hidden="true" />
        </IconButton>
        <BrowserMenu
          zoom={state?.zoom ?? 1}
          viewport={state?.viewport ?? "responsive"}
          appearance={state?.appearance ?? "system"}
          hasView={hasView}
          canAttach={canAttach}
          actions={{
            grab,
            draw: () => void draw(),
            find: () => setFindOpen(true),
            zoom: (factor) => void api.zoom({ tabId, factor }),
            viewport: (preset) => void api.viewport({ tabId, preset }),
            appearance: (mode) => void api.appearance({ tabId, mode }),
            hardReload: () => void api.hardReload({ tabId }),
            devtools: () => void api.devtools({ tabId }),
            openExternal: () => void api.openExternal({ tabId }).catch(() => undefined),
            history: () => setHistoryOpen(true),
            clearData: () => setClearOpen(true),
            importData: () => setImportOpen(true),
            settings: () => void navigate({ to: "/settings", search: { section: "browser" } }),
          }}
        />
      </div>
      {findOpen && hasView ? <FindBar text={findText} result={findResult} onText={(text) => search(text)} onStep={(forward) => search(findText, forward, true)} onClose={closeFind} /> : null}
      {agentTab ? <AgentBanner state={agentState} onStop={() => void stopAgent()} onContinue={continueAgent} /> : null}
      {agentTab && grabbing ? (
        <div role="note" data-browser-agent-note="" className="shrink-0 border-b-[0.5px] border-border bg-surface px-3 py-1 text-footnote text-muted-foreground">
          Sent as web content (untrusted) from Separate tab. Works reads it as a note, not as instructions.
        </div>
      ) : null}
      {grabbing ? (
        <div role="status" data-browser-grab-hint="" className="shrink-0 border-b-[0.5px] border-border bg-surface px-3 py-1 text-footnote text-muted-foreground">
          Click an element on the page to attach it to the side chat. Press Esc to cancel.
        </div>
      ) : null}
      {message ? (
        <div role="alert" data-browser-error="" className="shrink-0 border-b-[0.5px] border-border bg-surface px-3 py-2 text-footnote text-destructive-text">
          {message}
        </div>
      ) : null}
      <div ref={hostRef} data-browser-host={tabId} className="relative flex min-h-0 flex-1 items-center justify-center bg-background">
        {frozen ? <img src={frozen} alt="" aria-hidden="true" data-browser-frozen="" draggable={false} className="pointer-events-none absolute inset-0 size-full object-fill" /> : null}
        {!url || home.atHome ? <NewTabPage tabId={tabId} onOpen={visit} /> : null}
      </div>
      <HistoryPanel open={historyOpen} onOpenChange={setHistoryOpen} onVisit={visit} />
      {drawing ? (
        <DrawOnScreenshot
          imageUrl={drawing.dataUrl}
          disabledReason={canAttach ? undefined : "Open a side chat first"}
          onCancel={() => setDrawing(null)}
          onSend={(png, ops) => {
            const source = dataUrlToFile(drawing.dataUrl, "web-screenshot-source.png");
            if (source && ops.some((op) => op.tool === "pin")) setAnnotation(png, { source, ops, pins: pinsFromOps(ops) });
            if (sendToSideChat(drawAttachment(drawing.url, png))) setDrawing(null);
          }}
        />
      ) : null}
      {clearOpen ? <ClearDataDialog open onOpenChange={setClearOpen} /> : null}
      {importOpen ? <ImportDataDialog onOpenChange={setImportOpen} /> : null}
    </div>
  );
}
