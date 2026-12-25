import { useEffect, useState } from "react";
import { Brain, History, Inbox, ListChecks, Plus, Search, UsersRound, Wrench } from "lucide-react";

/**
 * Susunan sidebar yang bisa diatur (36.11a, docs/design/rencana-sidebar-kustom.md): satu daftar item dan penyimpanannya.
 * Lebar dan bentuk tetap memakai kunci lama. Settings selalu tampil dan tidak ada di daftar (SB-3).
 */
export const SIDEBAR_LAYOUT_KEY = "works.sidebarLayout";
const CHANGE_EVENT = "works:sidebar-layout-change";

/** `count` = "Only when waiting". */
export type SidebarVisibility = "count" | "hide";

/** Urutan bawaan. `allowed` = pilihan selain Show (SB-3, SB-4). Item baru dari rilis berikutnya cukup ditambahkan di posisinya. */
export const SIDEBAR_ITEMS = [
  { id: "new", label: "New chat", icon: Plus, allowed: [] },
  { id: "search", label: "Search", icon: Search, allowed: ["hide"] },
  { id: "inbox", label: "Inbox", icon: Inbox, to: "/inbox", noun: "waiting", allowed: ["count"] },
  { id: "memory", label: "Memory", icon: Brain, to: "/memory", noun: "suggested", allowed: ["count", "hide"] },
  { id: "skills", label: "Skills & tools", icon: Wrench, to: "/skills-tools", noun: "waiting", allowed: ["count", "hide"] },
  { id: "tasks", label: "Tasks", icon: ListChecks, to: "/tasks", allowed: ["hide"] },
  { id: "teams", label: "Teams", icon: UsersRound, section: true, allowed: ["hide"] },
  { id: "recents", label: "Recents", icon: History, section: true, allowed: ["hide"] },
] as const;

export type SidebarItem = (typeof SIDEBAR_ITEMS)[number];
export type SidebarItemId = SidebarItem["id"];
/** `row`, `logo`, `counts` (36.11b): hanya nilai bukan bawaan yang disimpan; bawaan = 34 px, logo dan angka tampil. */
export type SidebarLayout = {
  order: SidebarItemId[];
  vis: Partial<Record<SidebarItemId, SidebarVisibility>>;
  row?: 28 | 40;
  logo?: false;
  counts?: false;
};

const DEFAULT_ORDER: SidebarItemId[] = SIDEBAR_ITEMS.map((item) => item.id);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Data rusak atau versi lain → bawaan; id dan pilihan tak dikenal diabaikan. */
export function parseSidebarLayout(raw: string | null): SidebarLayout {
  let data: unknown = null;
  try {
    data = JSON.parse(raw ?? "null");
  } catch {
    // bukan JSON: bawaan
  }
  const saved = isRecord(data) && data.version === 1 ? data : {};
  const order: SidebarItemId[] = [];
  for (const id of Array.isArray(saved.order) ? saved.order : []) {
    const known = DEFAULT_ORDER.find((item) => item === id);
    if (known && !order.includes(known)) order.push(known);
  }
  // Item yang belum tercatat masuk tepat setelah tetangga bawaannya (tetangga itu sudah pasti ada).
  DEFAULT_ORDER.forEach((id, index) => {
    if (!order.includes(id)) order.splice(index === 0 ? 0 : order.indexOf(DEFAULT_ORDER[index - 1]!) + 1, 0, id);
  });
  const vis: SidebarLayout["vis"] = {};
  const choices = isRecord(saved.vis) ? saved.vis : {};
  for (const item of SIDEBAR_ITEMS) {
    const choice = (item.allowed as readonly SidebarVisibility[]).find((value) => value === choices[item.id]);
    if (choice) vis[item.id] = choice;
  }
  const layout: SidebarLayout = { order, vis };
  if (saved.row === 28 || saved.row === 40) layout.row = saved.row;
  if (saved.logo === false) layout.logo = false;
  if (saved.counts === false) layout.counts = false;
  return layout;
}

export function readSidebarLayout(): SidebarLayout {
  try {
    return parseSidebarLayout(window.localStorage.getItem(SIDEBAR_LAYOUT_KEY));
  } catch {
    return parseSidebarLayout(null);
  }
}

/** Item "Only when waiting" tampil selama `waiting` > 0. */
export function isSidebarItemShown(layout: SidebarLayout, id: SidebarItemId, waiting: number): boolean {
  const choice = layout.vis[id];
  return !choice || (choice === "count" && waiting > 0);
}

export function saveSidebarLayout(layout: SidebarLayout): void {
  try {
    window.localStorage.setItem(SIDEBAR_LAYOUT_KEY, JSON.stringify({ version: 1, ...layout }));
  } catch {
    // penyimpanan diblokir: tidak ada pilihan tersimpan yang bisa diubah
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function showSidebarItem(id: SidebarItemId): void {
  const layout = readSidebarLayout();
  delete layout.vis[id];
  saveSidebarLayout(layout);
}

/** Berubah mengikuti jendela lain (`storage`) dan sidebar lain di jendela ini (menempel + overlay). */
export function useSidebarLayout(): SidebarLayout {
  const [layout, setLayout] = useState(readSidebarLayout);
  useEffect(() => {
    const sync = () => setLayout(readSidebarLayout());
    const onStorage = (event: StorageEvent) => {
      if (event.key === SIDEBAR_LAYOUT_KEY) sync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(CHANGE_EVENT, sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CHANGE_EVENT, sync);
    };
  }, []);
  return layout;
}
