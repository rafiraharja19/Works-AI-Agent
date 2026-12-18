/**
 * Keadaan tab browser di renderer (34.6). View sebenarnya hidup di proses utama (`WebContentsView` terisolasi); modul ini hanya menyimpan
 * snapshot keadaan per tab dan menutup view saat tab ditutup atau dormant. Isi halaman tidak pernah lewat sini (hanya judul/URL/flag).
 */
import type { AgentControlState, BrowserState } from "@/lib/api";
import type { HomeNav } from "@/lib/browser/nav";
import { notify } from "@/lib/notify";
import { getWorkspaceLayout, openWorkspaceTab, subscribeWorkspaceLayout, updateWorkspaceTabMeta } from "@/lib/workspace";

const states = new Map<string, BrowserState>();
const listeners = new Set<() => void>();
const opened = new Set<string>();
const agentTabs = new Set<string>();
const agentControl = new Map<string, AgentControlState>();
let wired = false;
let reaping = false;
let version = 0;

const bridge = () => window.works?.desktop?.browser;
const emit = () => {
  version += 1;
  listeners.forEach((fn) => fn());
};

export const subscribeBrowser = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
export const browserVersion = () => version;
export const getBrowserState = (tabId: string): BrowserState | undefined => states.get(tabId);
export const isAgentTab = (tabId: string) => agentTabs.has(tabId);
/** 34.9d: "running" (sewa aktif), "paused" (pemilik mengambil alih) atau "idle". Status hanya dari proses main. */
export const getAgentControl = (tabId: string): AgentControlState => agentControl.get(tabId) ?? "idle";
export const isBrowserOpened = (tabId: string) => opened.has(tabId);
export const markBrowserOpened = (tabId: string) => void opened.add(tabId);
export const unmarkBrowserOpened = (tabId: string) => void opened.delete(tabId);

const homes = new Map<string, HomeNav>();
const NO_HOME: HomeNav = { homeOrigin: false, atHome: false };
/** Halaman awal sebagai entri riwayat pertama (lihat nav.ts); disimpan di sini agar selamat dari pane yang dilepas/dipasang. */
export const getHomeNav = (tabId: string): HomeNav => homes.get(tabId) ?? NO_HOME;
export function setHomeNav(tabId: string, patch: Partial<HomeNav>) {
  homes.set(tabId, { ...getHomeNav(tabId), ...patch });
  emit();
}

export function setBrowserState(tabId: string, state: BrowserState) {
  states.set(tabId, state);
  emit();
}

function reap() {
  const live = new Set<string>();
  for (const group of Object.values(getWorkspaceLayout().groups)) {
    for (const tab of group.tabs) if (tab.kind === "browser" && tab.dormant !== true) live.add(tab.id);
  }
  for (const tabId of [...opened]) {
    if (live.has(tabId)) continue;
    opened.delete(tabId);
    states.delete(tabId);
    homes.delete(tabId);
    agentTabs.delete(tabId);
    agentControl.delete(tabId);
    void bridge()?.close({ tabId }).catch(() => undefined);
  }
}

let agentWired = false;
/** 34.9c: proses main membuka tab agen sendiri; di sini ditampilkan sebagai tab browser. 34.9d: status kendali untuk banner. Dipasang sekali saat aplikasi mulai. */
export function wireAgentTab() {
  const api = bridge();
  if (agentWired || !api?.onAgentTab) return;
  agentWired = true;
  api.onAgentTab((tabId, state) => {
    agentTabs.add(tabId);
    opened.add(tabId); // sudah dibuat proses main: pane tidak boleh memanggil open()
    states.set(tabId, state);
    openWorkspaceTab({ id: tabId, kind: "browser", title: "Separate tab", url: state.url, dormant: false });
    wireBrowser();
    emit();
  });
  api.onAgentControl?.((tabId, state) => {
    if (!agentTabs.has(tabId)) return;
    agentControl.set(tabId, state);
    emit();
  });
}

/** Dipasang sekali saat tab browser pertama tampil. */
export function wireBrowser() {
  const api = bridge();
  if (wired || !api) return;
  wired = true;
  if (!reaping) {
    reaping = true;
    subscribeWorkspaceLayout(reap);
  }
  api.onState((tabId, state) => {
    if (!opened.has(tabId)) return;
    states.set(tabId, state);
    const host = (() => {
      try {
        return new URL(state.url).hostname.replace(/^www\./, "");
      } catch {
        return "";
      }
    })();
    const title = (state.title || host).slice(0, 80);
    updateWorkspaceTabMeta(tabId, { ...(title ? { title } : {}), ...(state.url ? { url: state.url } : {}) });
    emit();
  });
  api.onPopup((_tabId, url) => {
    openWorkspaceTab({ kind: "browser", title: "Works browser", url, dormant: false });
  });
  api.onDownload(({ name }) => notify.action(`Saved ${name}`));
}
