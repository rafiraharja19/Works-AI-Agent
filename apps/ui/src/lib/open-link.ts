/**
 * Tujuan tautan (34.8, D4/O-6). Satu pintu untuk tautan dari konten tidak tepercaya (sumber web, hasil agent): Works Browser (bawaan) atau
 * browser sistem. Preferensi `works.linkTarget` di localStorage (pola ui-size), terpisah dari mode browser agent (Settings > Browser).
 * Kandidat pemakai berikutnya (belum dialihkan): chat-file-result, artifact card, picker Drive, OAuth; 34.9c untuk navigasi agent.
 */
import { TAB_LIMIT_MESSAGE } from "@/lib/browser/address";
import { notify } from "@/lib/notify";
import { getWorkspaceLayout, openWorkspaceTab } from "@/lib/workspace";

export const LINK_TARGET_STORAGE_KEY = "works.linkTarget";
export type LinkTarget = "works" | "system";

export function getLinkTarget(): LinkTarget {
  try {
    return window.localStorage.getItem(LINK_TARGET_STORAGE_KEY) === "system" ? "system" : "works";
  } catch {
    return "works";
  }
}

export function setLinkTarget(target: LinkTarget): void {
  try {
    window.localStorage.setItem(LINK_TARGET_STORAGE_KEY, target);
  } catch {
    // penyimpanan diblokir: berlaku untuk sesi ini saja
  }
}

const REFUSED = { invalid: "Only http and https links can be opened here.", blocked: "That link points to a port used by Works and was not opened.", limit: TAB_LIMIT_MESSAGE } as const;

const openSystem = (url: string) => void window.open(url, "_blank", "noopener,noreferrer");

export interface LinkClick {
  ctrlKey?: boolean;
  metaKey?: boolean;
  button?: number;
}

/** `source` hanya untuk pemanggil/uji; tidak pernah dicatat dengan URL. Mengembalikan tujuan yang dipakai, atau null bila ditolak. */
export async function openLink(url: string, opts: { source: string; click?: LinkClick }): Promise<"works" | "system" | null> {
  const click = opts.click;
  const optOut = Boolean(click?.ctrlKey || click?.metaKey || (click?.button ?? 0) === 1);
  const browser = window.works?.desktop?.browser;
  const useWorks = getLinkTarget() === "works" && !optOut && Boolean(browser);
  // Skema selain http/https tidak pernah diteruskan ke tab maupun ke shell.openExternal.
  if (!/^https?:\/\//i.test(url) || url.length > 2048) {
    notify.error(REFUSED.invalid);
    return null;
  }
  if (!useWorks || !browser) {
    openSystem(url);
    return "system";
  }
  try {
    const verdict = await browser.check({ url });
    if (!verdict.ok) {
      notify.error(REFUSED[verdict.reason]);
      return null;
    }
  } catch {
    notify.error("Could not open the link.");
    return null;
  }
  // Tab browser sudah ada: tambah di kelompoknya. Belum ada: buka panel samping (openParallel) agar chat dan composer tetap terlihat dan fokus papan ketik tidak berpindah.
  const home = Object.values(getWorkspaceLayout().groups).find((g) => g.tabs.some((t) => t.kind === "browser" && t.dormant !== true));
  openWorkspaceTab({ kind: "browser", title: "Works browser", url, dormant: false }, home ? { groupId: home.id } : { openParallel: true });
  return "works";
}
