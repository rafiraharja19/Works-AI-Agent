/** Penguraian dan format tanggal-jam lokal `YYYY-MM-DDTHH:mm` / `HH:mm` untuk `DateTimeField` dan `TimeField` (14b.17a). */
export const pad = (value: number) => String(value).padStart(2, "0");

export type DateTimeParts = { year: number; month: number; day: number; hour: number; minute: number };

export function parseDateTime(text: string): DateTimeParts | null {
  const match = /^\s*(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})\s*$/.exec(text);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [number, number, number, number, number];
  const probe = new Date(year, month - 1, day, hour, minute);
  const exact = probe.getFullYear() === year && probe.getMonth() === month - 1 && probe.getDate() === day && probe.getHours() === hour && probe.getMinutes() === minute;
  return exact && hour < 24 && minute < 60 ? { year, month, day, hour, minute } : null;
}

export function formatDateTime(parts: DateTimeParts): string {
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function parseTime(text: string): { hour: number; minute: number } | null {
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(text);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}
