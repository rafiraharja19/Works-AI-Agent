import { useEffect, useState } from "react";
import { useI18n, type Translate } from "@/lib/i18n";

export function LiveClock() {
  const { t, locale } = useI18n();
  const dateFmt = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div className="rounded-2xl border border-border bg-card px-5 py-4 text-right">
      <p className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{t("dash.now")}</p>
      <p className="font-display text-3xl font-bold tabular-nums text-primary sm:text-4xl">
        {now ? `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}` : "--:--:--"}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{now ? dateFmt.format(now) : "\u00a0"}</p>
    </div>
  );
}

export function useCountdown(iso: string, t: Translate) {
  const [ms, setMs] = useState<number | null>(null);

  useEffect(() => {
    const target = new Date(iso).getTime();
    const tick = () => setMs(target - Date.now());
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [iso]);

  if (ms === null) return { label: "—", passed: false, urgent: false };
  if (ms <= 0) return { label: t("time.passed"), passed: true, urgent: false };

  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const parts = [
    ...(days > 0 ? [`${days} ${t("time.days")}`] : []),
    ...(days > 0 || hours > 0 ? [`${hours} ${t("time.hours")}`] : []),
    `${minutes} ${t("time.minutes")}`,
  ];
  return {
    label: `${t("time.remaining")} ${parts.join(" ")}`,
    passed: false,
    urgent: ms < 24 * 3600 * 1000,
  };
}
