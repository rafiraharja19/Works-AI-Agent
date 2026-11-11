import { useEffect, useState } from "react";
import { APPEARANCE_EVENT, prefersReducedMotion } from "@/lib/appearance";
import { useI18n } from "@/lib/i18n";
import { useWorksChat } from "@/lib/use-works-chat";
import { ChatComposer } from "@/components/chat-composer";
import { UnstyledButton } from "@/components/ui/unstyled";

export function ChatLandingState() {
  const { t } = useI18n();
  const {
    send,
    pending,
    attachments,
    prefill,
    incognito,
  } = useWorksChat();
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const animatedPlaceholders = [
    t("bot.landingPlaceholderSchedule"),
    t("bot.landingPlaceholderTasks"),
    t("bot.landingPlaceholderPlan"),
    t("bot.landingPlaceholderGreeting"),
    t("bot.landingPlaceholderExplain"),
  ];
  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let interval: number | undefined;

    const syncRotation = () => {
      if (interval !== undefined) window.clearInterval(interval);
      if (prefersReducedMotion()) {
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
    window.addEventListener(APPEARANCE_EVENT, syncRotation);
    return () => {
      reducedMotion.removeEventListener("change", syncRotation);
      window.removeEventListener(APPEARANCE_EVENT, syncRotation);
      if (interval !== undefined) window.clearInterval(interval);
    };
  }, [animatedPlaceholders.length]);

  return (
    <div className="flex w-full max-w-3xl flex-col items-center justify-center gap-6 px-3 py-12 text-center sm:px-6 sm:py-16">
      <h2 className="font-display text-large-title font-semibold text-foreground sm:text-large-title">
        {t("bot.landingGreetingNeutral")}
      </h2>

      <ChatComposer
        variant="landing"
        modelConversationId={incognito ? undefined : null}
        modeConversationId={incognito ? undefined : null}
        pending={pending}
        attachments={attachments}
        prefill={prefill}
        onSend={send}
        placeholder={animatedPlaceholders[placeholderIndex]}
      />

      <div className="grid w-full max-w-2xl gap-3 text-left sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-body font-semibold text-foreground">{t("bot.landingCanHelpTitle")}</h2>
          <ul className="mt-2 space-y-2 text-footnote leading-relaxed text-muted-foreground">
            <li>{t("bot.landingCanHelpSchedule")}</li>
            <li>{t("bot.landingCanHelpResearch")}</li>
            <li>{t("bot.landingCanHelpFiles")}</li>
            <li>{t("bot.landingCanHelpWeb")}</li>
          </ul>
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-body font-semibold text-foreground">{t("bot.landingLimitsTitle")}</h2>
          <ul className="mt-2 space-y-2 text-footnote leading-relaxed text-muted-foreground">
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
          <UnstyledButton
            key={idx}
            type="button"
            onClick={() => void send(suggestion)}
            className="min-h-10 rounded-lg border border-border bg-surface px-3 py-1 font-mono text-footnote font-semibold text-accent-link transition-colors hover:border-accent "
          >
            {suggestion}
          </UnstyledButton>
        ))}
      </div>

      <p className="text-footnote text-muted-foreground font-mono">{t("bot.empty")}</p>
    </div>
  );
}
