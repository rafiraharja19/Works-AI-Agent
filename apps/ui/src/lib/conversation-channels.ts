import type { ConversationRow } from "@/lib/conversations";

/**
 * Pengelompokan Recents per kanal asal (14b.2c, G2/G4/Q4). `origin_channel` datang dari backend (B1);
 * nilai kosong atau tak dikenal dianggap `desktop`. Penjadwal dan webhook digabung menjadi satu grup "Automations".
 */
export type ChannelGroup = "desktop" | "whatsapp" | "telegram" | "email" | "automations";

export const CHANNEL_GROUPS: ReadonlyArray<{ id: ChannelGroup; label: string }> = [
  { id: "desktop", label: "Desktop" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "telegram", label: "Telegram" },
  { id: "email", label: "Email" },
  { id: "automations", label: "Automations" },
];

/** Filter cepat di atas daftar: Automations tidak diberi tombol sendiri (muncul di "All"). */
export const CHANNEL_FILTERS: ReadonlyArray<{ id: "all" | ChannelGroup; label: string }> = [
  { id: "all", label: "All" },
  { id: "desktop", label: "Desktop" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "telegram", label: "Telegram" },
  { id: "email", label: "Email" },
];

export function channelOf(row: Pick<ConversationRow, "origin_channel">): ChannelGroup {
  switch (row.origin_channel) {
    case "whatsapp":
    case "telegram":
    case "email":
      return row.origin_channel;
    case "scheduler":
    case "webhook":
      return "automations";
    default:
      return "desktop"; // desktop, web-remote, kosong
  }
}

/** Grup yang punya isi, urut tetap seperti `CHANNEL_GROUPS`. */
export function groupByChannel<T extends Pick<ConversationRow, "origin_channel">>(rows: T[]): Array<{ id: ChannelGroup; label: string; rows: T[] }> {
  return CHANNEL_GROUPS.map(({ id, label }) => ({ id, label, rows: rows.filter((row) => channelOf(row) === id) })).filter((group) => group.rows.length > 0);
}

const COLLAPSED_KEY = "works.channelCollapsed";

export function readCollapsedChannels(): ChannelGroup[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(COLLAPSED_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is ChannelGroup => CHANNEL_GROUPS.some((group) => group.id === id)) : [];
  } catch {
    return [];
  }
}

export function writeCollapsedChannels(ids: ChannelGroup[]): void {
  try {
    window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify(ids));
  } catch {
    // penyimpanan diblokir: lipatan tetap berlaku untuk sesi ini
  }
}
