/**
 * Indeks "Search settings" (14b-L L3.8). Entri pane diambil dari daftar pane; entri kartu dan opsi dibaca dari sumber
 * komponen pane (`PaneCard title`, `Row`/`PaneRow`/`PaneSwitch label`), jadi tidak ada daftar manual yang bisa basi.
 * Label dinamis (bukan string literal) tidak masuk indeks.
 */

import { createContext } from "react";
import { SIDEBAR_ITEMS } from "./sidebar-layout";

export type SettingsEntryKind = "pane" | "card" | "option";
/** `page`: pane Teams saja; halaman tempat kartunya tampil (halaman Team atau halaman Bot). */
export type SettingsEntry = { kind: SettingsEntryKind; paneId: string; label: string; page?: "team" | "bot" };
export type SettingsPaneInfo = { id: string; label: string };

/** Berkas sumber pane (selain `*-section.tsx` pane itu sendiri) → id pane tempat kartunya tampil. */
export const SOURCE_PANE: Record<string, string> = {
  "chat-section": "chat",
  "appearance-section": "appearance",
  "code-theme-picker": "appearance",
  "sidebar-section": "sidebar",
  "team-size-page": "sidebar",
  "notifications-section": "notifications",
  "personal-section": "personal",
  "learning-card": "personal",
  "providers-section": "models",
  "local-model-catalog": "models",
  "keys-section": "models",
  "google-section": "google",
  "usage-section": "usage",
  "activity-insights": "usage",
  "approvals-section": "approvals",
  "access-section": "access",
  "project-instructions-card": "access",
  "automations-section": "automations",
  "proactive-card": "automations",
  "tool-hooks-card": "automations",
  "webhooks-card": "automations",
  "team-section": "teams",
  "bots-section": "teams",
  "bot-docs": "teams",
  "bot-alerts": "teams",
  "bot-automation": "teams",
  "subagents-section": "subagents",
  "subagents-settings-card": "subagents",
  "subagent-icon-picker": "subagents",
  "external-agents-section": "external-agents",
  "plugins-section": "plugins",
  "browser-section": "browser",
  "remote-section": "remote",
  "push-card": "remote",
  "email-card": "remote",
  "whatsapp-card": "remote",
  "progress-updates": "remote",
  "data-section": "data",
  "memory-upkeep-card": "data",
  "storage-section": "storage",
  "desktop-section": "desktop",
  "dependencies-card": "desktop",
  "diagnostics-section": "diagnostics",
  "developer-section": "developer",
  "agent-instructions": "developer",
};

/** Plugin pindah ke Skills & tools: `plugins` bukan pane, jadi satu hasil pencarian tetap yang membuka daftarnya. */
export const PLUGINS_ENTRY: SettingsEntry = { kind: "card", paneId: "plugins", label: "Plugins" };

/** Kartu dan baris milik halaman satu provider: tidak bisa dicapai dari daftar, jadi tidak diindeks. */
const PROVIDER_PAGE_ONLY = new Set(["API keys", "Provider settings", "Remove", "Remove this provider", "LM Studio", "Enabled"]);

const CARD_TAGS = "PaneCard";
const OPTION_TAGS = "Row|PaneRow|PaneSwitch";
const ATTR = (name: string) => `\\b${name}="([^"]{2,80})"`;
const CARD_RE = new RegExp(`<(?:${CARD_TAGS})\\b[^<]*?${ATTR("title")}`, "g");
const OPTION_RE = new RegExp(`<(?:${OPTION_TAGS})\\b[^<]*?${ATTR("label")}`, "g");

/** Label tampil dari satu berkas sumber, berurutan dan tanpa duplikat. */
export function parseSource(source: string): { cards: string[]; options: string[] } {
  const take = (re: RegExp) => [...new Set([...source.matchAll(re)].map((m) => m[1]))];
  return { cards: take(CARD_RE), options: take(OPTION_RE) };
}

/** `sources`: nama berkas (tanpa ekstensi) → isi. Pane yang tak ada di `panes` (mis. desktop-only) dilewati. */
export function buildSettingsIndex(sources: Record<string, string>, panes: readonly SettingsPaneInfo[]): SettingsEntry[] {
  const visible = new Set(panes.map((pane) => pane.id));
  const entries: SettingsEntry[] = panes.map((pane) => ({ kind: "pane", paneId: pane.id, label: pane.label }));
  const seen = new Set(entries.map((e) => `${e.paneId}|${e.label.toLowerCase()}`));
  for (const [file, source] of Object.entries(sources)) {
    const paneId = SOURCE_PANE[file];
    if (!paneId || !visible.has(paneId)) continue;
    const { cards, options } = parseSource(source);
    for (const [kind, labels] of [["card", cards], ["option", options]] as const) {
      for (const label of labels) {
        if (file === "providers-section" && PROVIDER_PAGE_ONLY.has(label)) continue;
        if (file === "activity-insights" && label !== "Activity insights") continue; // kartu halaman rincian, tidak tercapai dari pane
        if (file === "team-size-page") continue; // sama: halaman rincian, dicari lewat baris "Team and bot size"
        const key = `${paneId}|${label.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const page = paneId !== "teams" ? undefined : file === "team-section" ? "team" : "bot";
        entries.push({ kind, paneId, label, ...(page && { page }) });
      }
    }
  }
  // Daftar urutan Settings › Sidebar dibuat dari data, jadi labelnya tidak terbaca dari sumber pane.
  if (visible.has("sidebar")) {
    for (const { label } of SIDEBAR_ITEMS) entries.push({ kind: "option", paneId: "sidebar", label });
  }
  return entries;
}

const KIND_ORDER: Record<SettingsEntryKind, number> = { pane: 0, card: 1, option: 2 };

/** Cocok = substring tanpa beda huruf besar/kecil; urut pane → kartu → opsi (stabil). */
export function searchSettings(index: readonly SettingsEntry[], query: string, limit = 30): SettingsEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return index
    .map((entry, order) => ({ entry, order }))
    .filter(({ entry }) => entry.label.toLowerCase().includes(q))
    .sort((a, b) => KIND_ORDER[a.entry.kind] - KIND_ORDER[b.entry.kind] || a.order - b.order)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

/** Pecah label menjadi potongan; `hit` = bagian yang cocok dengan query (untuk `<mark>`). */
export function splitMatch(label: string, query: string): { text: string; hit: boolean }[] {
  const q = query.trim().toLowerCase();
  const at = q ? label.toLowerCase().indexOf(q) : -1;
  if (at < 0) return [{ text: label, hit: false }];
  return [
    { text: label.slice(0, at), hit: false },
    { text: label.slice(at, at + q.length), hit: true },
    { text: label.slice(at + q.length), hit: false },
  ].filter((part) => part.text);
}

/** Target di halaman Bot: tanpa Bot terbuka, pencarian berhenti di daftar Bot. */
export const isBotPageTarget = (entry: SettingsEntry) => entry.page === "bot";
/** Target pencarian yang sedang dituju, untuk pane yang harus membuka sesuatu lebih dulu. */
export const SettingsTargetContext = createContext<SettingsEntry | null>(null);

/** Elemen target di isi pane: judul kartu (`h2` → `section`) atau label opsi (`label` → baris `Row`). Pane: tanpa target. */
export function findTarget(root: ParentNode, entry: SettingsEntry): HTMLElement | null {
  if (entry.kind === "pane") return null;
  const want = entry.label.trim().toLowerCase();
  const selector = entry.kind === "card" ? "h2" : "label, [data-row-label]"; // `data-row-label`: baris yang seluruhnya tombol
  for (const el of root.querySelectorAll<HTMLElement>(selector)) {
    if (el.textContent?.trim().toLowerCase() !== want) continue;
    return (entry.kind === "card" ? el.closest("section") : el.parentElement?.parentElement) ?? el;
  }
  return null;
}

export const HIGHLIGHT_MS = 1500;
const HIGHLIGHT = "color-mix(in srgb, var(--accent) 12%, transparent)";

/** Gulir ke target lalu sorot sebentar; reduced motion: gulir langsung dan sorot statis. */
export function revealTarget(el: HTMLElement, reduced: boolean): void {
  el.scrollIntoView?.({ block: "center", behavior: reduced ? "auto" : "smooth" });
  if (!reduced && typeof el.animate === "function") {
    el.animate([{ backgroundColor: HIGHLIGHT }, { backgroundColor: HIGHLIGHT, offset: 0.5 }, { backgroundColor: "transparent" }], { duration: HIGHLIGHT_MS });
    return;
  }
  el.style.backgroundColor = HIGHLIGHT;
  setTimeout(() => { el.style.backgroundColor = ""; }, HIGHLIGHT_MS);
}
