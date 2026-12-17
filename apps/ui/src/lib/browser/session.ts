/**
 * Keadaan tab browser di renderer (34.6). View sebenarnya hidup di proses utama (`WebContentsView` terisolasi); modul ini hanya menyimpan
 * snapshot keadaan per tab dan menutup view saat tab ditutup atau dormant. Isi halaman tidak pernah lewat sini (hanya judul/URL/flag).
 */
import type { BrowserState } from "@/lib/api";
import { notify } from "@/lib/notify";
import { getWorkspaceLayout, openWorkspaceTab, subscribeWorkspaceLayout, updateWorkspaceTabMeta } from "@/lib/workspace";

const states = new Map<string, BrowserState>();
const listeners = new Set<() => void>();
const opened = new Set<string>();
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
export const isBrowserOpened = (tabId: string) => opened.has(tabId);
export const markBrowserOpened = (tabId: string) => void opened.add(tabId);
export const unmarkBrowserOpened = (tabId: string) => void opened.delete(tabId);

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
    void bridge()?.close({ tabId }).catch(() => undefined);
  }
}

let agentWired = false;
/** 34.9c: proses main membuka tab agen sendiri; di sini hanya ditampilkan sebagai tab browser (tanpa banner/Stop: 34.9d). Dipasang sekali saat aplikasi mulai. */
export function wireAgentTab() {
  const api = bridge();
  if (agentWired || !api?.onAgentTab) return;
  agentWired = true;
  api.onAgentTab((tabId, state) => {
    opened.add(tabId); // sudah dibuat proses main: pane tidak boleh memanggil open()
    states.set(tabId, state);
    openWorkspaceTab({ id: tabId, kind: "browser", title: "Separate tab", url: state.url, dormant: false });
    wireBrowser();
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
