import { createElement } from "react";
import { useI18n, type Lang } from "@/lib/i18n";

type MessageTimeLabels = {
  yesterday?: string;
};

type MessageTime = {
  label: string;
  full: string;
  iso: string;
};

function isSameLocalDay(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

function formatHourMinute(date: Date, locale: string) {
  const parts = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

function formatDayMonth(date: Date, locale: string) {
  const parts = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).formatToParts(
    date,
  );
  const day = parts.find((part) => part.type === "day")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  return `${day} ${month}`.trim();
}

/** Format waktu pesan berdasarkan hari lokal pembaca, tanpa dependensi tanggal tambahan. */
export function formatMessageTime(
  ms: number,
  lang: Lang,
  now = Date.now(),
  labels: MessageTimeLabels = {},
): MessageTime {
  const date = new Date(ms);
  const currentDate = new Date(now);
  const locale = lang === "id" ? "id-ID" : "en-US";
  const hourMinute = formatHourMinute(date, locale);
  const fullDate = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  const full = lang === "id" ? `${fullDate} pukul ${hourMinute}` : `${fullDate} at ${hourMinute}`;
  const yesterday = new Date(currentDate);
  yesterday.setDate(currentDate.getDate() - 1);

  let label: string;
  if (isSameLocalDay(date, currentDate)) {
    label = hourMinute;
  } else if (isSameLocalDay(date, yesterday)) {
    label = `${labels.yesterday ?? (lang === "id" ? "Kemarin" : "Yesterday")} ${hourMinute}`;
  } else {
    const dayMonth = formatDayMonth(date, locale);
    label =
      date.getFullYear() === currentDate.getFullYear()
        ? `${dayMonth}, ${hourMinute}`
        : `${dayMonth} ${date.getFullYear()}, ${hourMinute}`;
  }

  return { label, full, iso: date.toISOString() };
}

/** Elemen waktu ringkas dengan nama aksesibel berupa tanggal dan jam lengkap. */
export function MessageTimestamp({
  createdAt,
  className = "",
}: {
  createdAt: number;
  className?: string;
}) {
  const { lang, t } = useI18n();
  const { label, full, iso } = formatMessageTime(createdAt, lang, Date.now(), {
    yesterday: t("bot.messageTimeYesterday"),
  });

  return createElement(
    "time",
    {
      dateTime: iso,
      title: full,
      "aria-label": full,
      className: `inline-flex min-w-0 shrink-0 items-center whitespace-nowrap px-1 text-footnote text-muted-foreground ${className}`,
    },
    label,
  );
}
