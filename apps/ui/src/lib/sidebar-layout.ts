import { useEffect, useState } from "react";
import { isToday, isYesterday, subDays } from "date-fns";
import { Brain, History, Inbox, ListChecks, Plus, Search, UsersRound, Wrench } from "lucide-react";
import { CHANNEL_FILTERS, channelOf, groupByChannel, type ChannelGroup } from "@/lib/conversation-channels";
import type { ConversationRow } from "@/lib/conversations";
import { parseTeamSize, type TeamSize } from "@/lib/team-size";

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
  /** Teams (36.11c, SB-7). Kosong = urutan sendiri, semua Team tampil. */
  teamSort?: "needs" | "recent" | "name";
  teamHideQuiet?: true;
  /** Ukuran baris Team dan Bot (38.2t): hanya nilai bukan bawaan. */
  size?: Partial<TeamSize>;
  /** Recents (36.11c, SB-8). Kosong = grup tanggal, semua chat, Starred dan saringan kanal tampil. */
  chatGroup?: "none";
  chatLimit?: 5 | 20;
  starred?: false;
  channelFilter?: false;
  /** 38.2y: bagian tinggi Teams dari Teams + Recents (0–1). Kosong = otomatis. */
  teamsShare?: number;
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
  if (saved.teamSort === "needs" || saved.teamSort === "recent" || saved.teamSort === "name") layout.teamSort = saved.teamSort;
  if (saved.teamHideQuiet === true) layout.teamHideQuiet = true;
  if (saved.chatGroup === "none") layout.chatGroup = "none";
  if (saved.chatLimit === 5 || saved.chatLimit === 20) layout.chatLimit = saved.chatLimit;
  if (saved.starred === false) layout.starred = false;
  if (saved.channelFilter === false) layout.channelFilter = false;
  // Sakelar "Show last message" lama (36.11c) = posisi "Hidden".
  const stored = isRecord(saved.size) ? saved.size : {};
  const size = parseTeamSize(saved.teamPreview === false ? { sub: "none", ...stored } : stored);
  if (size) layout.size = size;
  if (typeof saved.teamsShare === "number" && saved.teamsShare > 0 && saved.teamsShare < 1) layout.teamsShare = saved.teamsShare;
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

/** `waiting` = permintaan izin atau pertanyaan; `busy` = ada yang berjalan, belum dibaca, gagal, atau menunggu. */
export type TeamRank = { waiting: number; busy: boolean; latest: number; name: string; active: boolean; pinned: boolean };

/** Saring Team yang sepi lalu urutkan; Team yang di-pin tetap di atas. Team terbuka atau yang menunggu tidak pernah disembunyikan. */
export function arrangeTeams<T>(teams: T[], { teamSort, teamHideQuiet }: SidebarLayout, rank: (team: T) => TeamRank): T[] {
  const ranked = teams.map((team) => ({ team, rank: rank(team) })).filter(({ rank: r }) => !teamHideQuiet || r.active || r.busy || r.waiting > 0);
  if (teamSort) {
    ranked.sort(({ rank: a }, { rank: b }) => {
      const pinned = Number(b.pinned) - Number(a.pinned);
      if (pinned) return pinned;
      if (teamSort === "name") return a.name.localeCompare(b.name);
      if (teamSort === "recent") return b.latest - a.latest;
      return b.waiting - a.waiting || Number(b.busy) - Number(a.busy);
    });
  }
  return ranked.map((entry) => entry.team);
}

function dateLabel(dateIso: string | null): string {
  if (!dateIso) return "Older";
  const date = new Date(dateIso);
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  if (date > subDays(new Date(), 7)) return "Previous 7 days";
  return "Older";
}

const DATE_ORDER = ["Today", "Yesterday", "Previous 7 days", "Older", ""];

/** Isi Recents (SB-8), dipakai sidebar asli dan pratinjaunya: Starred, saringan kanal, jumlah chat, dan grup tanggal. */
export function arrangeRecents<T extends Pick<ConversationRow, "origin_channel" | "pinned" | "last_message_at" | "updated_at"> & Partial<Pick<ConversationRow, "ai_status" | "beyond_recent">>>(
  all: T[],
  { chatGroup, chatLimit, starred, channelFilter }: SidebarLayout,
  filter: "all" | ChannelGroup,
) {
  // Chat berbintang di luar halaman terbaru hanya untuk Starred: isi Recents tidak bertambah.
  const rows = all.filter((row) => !row.beyond_recent || (starred !== false && row.pinned));
  const channels = groupByChannel(rows);
  // Judul kanal dan filter hanya berguna bila ada lebih dari satu kanal.
  const multiChannel = channels.length > 1;
  // Chip hanya bila lebih dari satu kanal yang punya chip (Automations tidak punya chip).
  const filterOptions = CHANNEL_FILTERS.filter((entry) => entry.id === "all" || channels.some((channel) => channel.id === entry.id));
  const showFilter = channelFilter !== false && filterOptions.length > 2;
  const activeFilter = showFilter ? filter : "all";
  const visible = activeFilter === "all" ? rows : rows.filter((row) => channelOf(row) === activeFilter);
  // Starred dimatikan: chat berbintang kembali ke daftar biasa.
  const inStarred = (row: T) => starred !== false && row.pinned;
  // Chat yang menunggu izin tidak pernah dibuang oleh batas (audit 36.11d, F2).
  const waiting = (row: T) => row.ai_status === "awaiting_input";
  const latest = chatLimit
    ? new Set([
        ...visible
          .filter((row) => !inStarred(row) && !waiting(row))
          .sort((a, b) => (b.last_message_at ?? b.updated_at).localeCompare(a.last_message_at ?? a.updated_at))
          .slice(0, chatLimit),
        ...visible.filter(waiting),
      ])
    : null;
  const grouped = multiChannel && activeFilter === "all";
  const sections = (grouped ? channels : groupByChannel(visible)).flatMap((channel) => {
    const listed = channel.rows.filter((row) => !inStarred(row) && (!latest || latest.has(row)));
    if (listed.length === 0) return [];
    const byDate = new Map<string, T[]>();
    for (const row of listed) {
      const label = chatGroup === "none" ? "" : dateLabel(row.last_message_at ?? row.updated_at);
      byDate.set(label, [...(byDate.get(label) ?? []), row]);
    }
    const groups = DATE_ORDER.filter((label) => byDate.has(label)).map((label) => [label, byDate.get(label)!] as const);
    return [{ id: channel.id, label: channel.label, count: listed.length, groups }];
  });
  return { pinned: visible.filter(inStarred), showFilter, filterOptions, activeFilter, grouped, sections };
}

/** Pindahkan `id` ke tempat `targetId`: ke atas berarti di depannya, ke bawah berarti di belakangnya. */
export function moveSidebarItem(order: SidebarItemId[], id: SidebarItemId, targetId: SidebarItemId): SidebarItemId[] {
  const next = order.filter((entry) => entry !== id);
  next.splice(order.indexOf(targetId), 0, id);
  return next;
}

export function hiddenMessage(id: SidebarItemId, choice: SidebarVisibility): string {
  const { label } = SIDEBAR_ITEMS.find((item) => item.id === id)!;
  if (id === "inbox") return "Inbox shows only when something waits";
  return choice === "hide" ? `${label} hidden. Find it under More.` : `${label} shows only when something waits`;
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

/** Undo untuk satu item: hanya pilihan item itu yang kembali; sisanya dibaca ulang. */
export function restoreSidebarItem(id: SidebarItemId, choice: SidebarVisibility | undefined): void {
  const now = readSidebarLayout();
  saveSidebarLayout({ ...now, vis: { ...now.vis, [id]: choice } });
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
