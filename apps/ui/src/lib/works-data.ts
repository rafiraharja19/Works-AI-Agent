import type { TranslationKey } from "@/lib/i18n";
import { BookOpen, FileText, Megaphone, Mic, Trophy, type LucideIcon } from "lucide-react";

export type EventCategory = "tugas" | "ujian" | "competition" | "seminar" | "announcement";

export interface CategoryMeta {
  labelKey: TranslationKey;
  /** Design-system token slug, e.g. `cat-tugas`. */
  token: string;
  keyword: string;
  icon: LucideIcon;
  /** Soft background + readable foreground utility classes. */
  soft: string;
  /** Left border accent utility class. */
  border: string;
  /** Solid dot/icon color utility class. */
  dot: string;
  /** Raw color used by charts (Recharts cannot read Tailwind classes). */
  chart: string;
}

export const categoryMeta: Record<EventCategory, CategoryMeta> = {
  tugas: {
    labelKey: "cat.tugas",
    token: "cat-tugas",
    keyword: "!tugas",
    icon: BookOpen,
    soft: "border border-cat-tugas-border bg-cat-tugas text-cat-tugas-foreground",
    border: "border-l-4 border-l-cat-tugas-foreground",
    dot: "text-cat-tugas-foreground",
    chart: "#3b82f6",
  },
  ujian: {
    labelKey: "cat.ujian",
    token: "cat-ujian",
    keyword: "!ujian",
    icon: FileText,
    soft: "border border-cat-ujian-border bg-cat-ujian text-cat-ujian-foreground",
    border: "border-l-4 border-l-cat-ujian-foreground",
    dot: "text-cat-ujian-foreground",
    chart: "#ef4444",
  },
  competition: {
    labelKey: "cat.competition",
    token: "cat-competition",
    keyword: "!lomba",
    icon: Trophy,
    soft: "border border-cat-competition-border bg-cat-competition text-cat-competition-foreground",
    border: "border-l-4 border-l-cat-competition-foreground",
    dot: "text-cat-competition-foreground",
    chart: "#f97316",
  },
  seminar: {
    labelKey: "cat.seminar",
    token: "cat-seminar",
    keyword: "!seminar",
    icon: Mic,
    soft: "border border-cat-seminar-border bg-cat-seminar text-cat-seminar-foreground",
    border: "border-l-4 border-l-cat-seminar-foreground",
    dot: "text-cat-seminar-foreground",
    chart: "#a855f7",
  },
  announcement: {
    labelKey: "cat.announcement",
    token: "cat-announcement",
    keyword: "!info",
    icon: Megaphone,
    soft: "border border-cat-announcement-border bg-cat-announcement text-cat-announcement-foreground",
    border: "border-l-4 border-l-cat-announcement-foreground",
    dot: "text-cat-announcement-foreground",
    chart: "#22c55e",
  },
};

export const categoryKeys = Object.keys(categoryMeta) as EventCategory[];

export function isEventCategory(value: string): value is EventCategory {
  return value in categoryMeta;
}

export const broadcasts = [
  {
    id: "b1",
    time: "07:00",
    label: "Ringkasan Harian",
    body: "*Works · Ringkasan Pagi*\n\nCek tugas hari ini di dashboard Works.\n\nBalas !tugas untuk daftar lengkap.",
  },
  {
    id: "b2",
    time: "18:00",
    label: "Pengingat H-1",
    body: "*Pengingat H-1*\n\nAda agenda yang jatuh tempo besok.\nBuka dashboard Works untuk detailnya.\n\nKetik !lomba untuk info lomba.",
  },
  {
    id: "b3",
    time: "12:00",
    label: "Info Kampus",
    body: "*Pengumuman Akademik*\n\nPembaruan jadwal akademik terbaru tersedia di Works.\nCek !info untuk pembaruan lainnya.",
  },
];
