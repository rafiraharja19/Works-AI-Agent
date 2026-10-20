import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useWorksChat } from "@/lib/use-works-chat";
import { ChatComposer } from "@/components/chat-composer";
import { ChatResearchProgress } from "@/components/chat-research-progress";
import { researchSession } from "@/lib/research/session";

export function ChatLandingState() {
  const { t } = useI18n();
  const {
    send,
    pending,
    attachments,
    prefill,
    research,
    researchBusy,
    researchBlocked,
    sendResearch,
  } = useWorksChat();
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const animatedPlaceholders = [
    t("bot.landingPlaceholderSchedule"),
    t("bot.landingPlaceholderTasks"),
    t("bot.landingPlaceholderPlan"),
    t("bot.landingPlaceholderGreeting"),
    t("bot.landingPlaceholderExam"),
  ];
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
        {t("bot.landingGreetingNeutral")}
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

      {/* Suggestion chips */}
      <div className="flex flex-wrap justify-center gap-2">
        {[
          t("bot.suggestSchedule"),
          t("bot.suggestTasks"),
          t("bot.suggestPlan"),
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
