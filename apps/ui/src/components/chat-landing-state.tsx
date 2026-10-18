import { useEffect, useMemo, useState } from "react";
import { addDays } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth-context";
import { useTaskuChat } from "@/lib/use-tasku-chat";
import { ChatComposer } from "@/components/chat-composer";
import { ChatResearchProgress } from "@/components/chat-research-progress";
import { researchSession } from "@/lib/research/session";
import { remindersQuery, isReminderVisible } from "@/lib/reminders";
import { completionsQuery } from "@/lib/completions";

export function ChatLandingState() {
  const { t } = useI18n();
  const { user, profile } = useAuth();
  const {
    send,
    pending,
    attachments,
    prefill,
    research,
    researchBusy,
    researchBlocked,
    sendResearch,
  } = useTaskuChat();
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const animatedPlaceholders = [
    t("bot.landingPlaceholderSchedule"),
    t("bot.landingPlaceholderTasks"),
    t("bot.landingPlaceholderPlan"),
    t("bot.landingPlaceholderGreeting"),
    t("bot.landingPlaceholderExam"),
  ];
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];
  const { data: events = [] } = useQuery(remindersQuery);
  const { data: completions = [] } = useQuery(completionsQuery(user?.id));
  const dueThisWeekCount = useMemo(() => {
    const now = new Date();
    const weekAhead = addDays(now, 7);
    const completedIds = new Set(completions.map((c) => c.reminder_id));
    return events.filter((event) => {
      if (completedIds.has(event.id)) return false;
      if (!isReminderVisible(event, now)) return false;
      const at = new Date(event.at);
      return at >= now && at <= weekAhead;
    }).length;
  }, [events, completions]);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let interval: number | undefined;

    const syncRotation = () => {
      if (interval !== undefined) window.clearInterval(interval);
      if (reducedMotion.matches) {
        setPlaceholderIndex(0);
        interval = undefined;
        return;
      }
      interval = window.setInterval(() => {
        setPlaceholderIndex((prev) => (prev + 1) % animatedPlaceholders.length);
      }, 3000);
    };

    syncRotation();
    reducedMotion.addEventListener("change", syncRotation);
    return () => {
      reducedMotion.removeEventListener("change", syncRotation);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [animatedPlaceholders.length]);

  return (
    <div className="flex w-full max-w-3xl flex-col items-center justify-center gap-6 px-3 py-12 text-center sm:px-6 sm:py-16">
      <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
        {firstName
          ? t("bot.landingGreeting", { name: firstName })
          : t("bot.landingGreetingNeutral")}
      </h1>

      <ChatResearchProgress
        state={research}
        onCancel={() => void researchSession.cancel()}
        onRetry={() => void researchSession.retry()}
      />
      <ChatComposer
        variant="landing"
        pending={pending}
        attachments={attachments}
        prefill={prefill}
        onSend={research.selected ? sendResearch : send}
        researchAvailable={research.available}
        researchSelected={research.selected}
        researchJobId={research.job?.id}
        researchDisabled={researchBlocked || researchBusy}
        onResearchToggle={(selected) => researchSession.setSelected(selected)}
        placeholder={animatedPlaceholders[placeholderIndex]}
      />

      <div className="grid w-full max-w-2xl gap-3 text-left sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">{t("bot.landingCanHelpTitle")}</h2>
          <ul className="mt-2 space-y-2 text-xs leading-relaxed text-muted-foreground">
            <li>{t("bot.landingCanHelpSchedule")}</li>
            <li>{t("bot.landingCanHelpStudy")}</li>
            <li>{t("bot.landingCanHelpFiles")}</li>
            <li>{t("bot.landingCanHelpWeb")}</li>
          </ul>
        </section>
        <section className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">{t("bot.landingLimitsTitle")}</h2>
          <ul className="mt-2 space-y-2 text-xs leading-relaxed text-muted-foreground">
            <li>{t("bot.landingLimitFallible")}</li>
            <li>{t("bot.landingLimitDashboard")}</li>
            <li>{t("bot.landingLimitConsent")}</li>
          </ul>
        </section>
      </div>

      {dueThisWeekCount > 0 && (
        <button
          type="button"
          onClick={() => void send(t("bot.proactivePlanPrompt"))}
          className="flex min-h-10 items-center gap-2 rounded-lg border border-accent/40 bg-accent/10 px-4 py-2 text-xs font-medium text-accent-link transition-colors hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <CalendarClock className="size-3.5" aria-hidden="true" />
          {t("bot.proactiveDueThisWeek", { n: String(dueThisWeekCount) })}
        </button>
      )}

      {/* Suggestion chips */}
      <div className="flex flex-wrap justify-center gap-2">
        {[
          t("bot.suggestSchedule"),
          t("bot.suggestTasks"),
          t("bot.suggestPlan"),
          "!tugas",
          "!lomba",
        ].map((suggestion, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => void send(suggestion)}
            className="min-h-10 rounded-lg border border-border bg-card px-3 py-1 font-mono text-xs font-medium text-accent-link transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {suggestion}
          </button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground font-mono">{t("bot.empty")}</p>
    </div>
  );
}
