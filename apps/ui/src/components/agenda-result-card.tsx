import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { categoryMeta } from "@/lib/works-data";
import { useI18n } from "@/lib/i18n";
import type { Reminder } from "@/lib/reminders";
import { useIsCompleted } from "@/lib/completions";
import { useCountdown } from "@/components/live-clock";
import { setChatOpen } from "@/lib/chat-store";

/** Compact agenda card used inside chat answers. */
export function AgendaResultCard({ event }: { event: Reminder }) {
  const { t } = useI18n();
  const meta = categoryMeta[event.category];
  const done = useIsCompleted(event.id);
  const { label, passed, urgent } = useCountdown(event.at, t);

  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">
          {meta ? t(meta.labelKey) : event.category}
        </span>
        <span aria-hidden>·</span>
        <span>{event.course || t("common.none")}</span>
        {done && (
          <span className="rounded-full bg-cat-announcement px-2 py-0.5 text-xs font-semibold text-cat-announcement-foreground">
            {t("dash.completed")}
          </span>
        )}
        {event.is_due_tomorrow && !done && !passed && (
          <span className="rounded-full bg-cat-competition px-2 py-0.5 text-xs font-semibold text-cat-competition-foreground">
            {t("dash.dueTomorrow")}
          </span>
        )}
        <span className="ml-auto tabular-nums">
          {event.day_label} {event.date_label}, {event.time_label}
        </span>
      </div>
      <p
        className={`mt-1.5 text-sm font-semibold ${done ? "text-muted-foreground line-through" : ""}`}
      >
        {event.title || t("common.untitled")}
      </p>
      <p className="text-measure text-sm text-muted-foreground">
        {event.location} — {event.detail}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("dash.createdBy")} {event.created_by_name}
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {passed ? (
          <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-muted-foreground">
            {t("bot.passed")}
          </span>
        ) : (
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium tabular-nums ${
              urgent ? "bg-status-danger-bg text-destructive-text" : "bg-secondary text-foreground"
            }`}
          >
            {label}
          </span>
        )}
        <Link
          to="/dashboard"
          search={{ open_agenda_id: event.id }}
          onClick={() => setChatOpen(false)}
          className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-full border border-primary/40 px-3 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
        >
          {t("bot.openDashboard")}
          <ExternalLink className="size-3.5" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
