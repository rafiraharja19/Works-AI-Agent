import { Link } from "@tanstack/react-router";
import { createContext, useContext, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n";

export type AiExplainability = {
  scheduleSourceCount?: number;
  webSourceCount?: number;
  fileNames?: string[];
  model?: string;
  route?: string;
  memoryUsed?: boolean;
};

const AiExplainabilityContext = createContext<AiExplainability | null>(null);

export function AiExplainabilityProvider({
  value,
  children,
}: {
  value: AiExplainability;
  children: ReactNode;
}) {
  return (
    <AiExplainabilityContext.Provider value={value}>{children}</AiExplainabilityContext.Provider>
  );
}

function useAiExplainability() {
  return useContext(AiExplainabilityContext);
}

/** Penjelasan singkat atas data yang benar-benar tersedia untuk satu jawaban AI. */
export function AiExplainPopover() {
  const { t } = useI18n();
  const data = useAiExplainability();
  const scheduleSourceCount = data?.scheduleSourceCount ?? 0;
  const webSourceCount = data?.webSourceCount ?? 0;
  const fileNames = data?.fileNames ?? [];
  const model = data?.model;
  const routeLabel =
    data?.route === "REMINDER_QUERY" ||
    data?.route === "TASK_QUERY" ||
    data?.route === "CALENDAR_QUERY"
      ? t("bot.explainRouteScheduleTasks")
      : data?.route === "FILE_ANALYSIS"
        ? t("bot.explainRouteFileAnalysis")
        : data?.route === "GENERAL_KNOWLEDGE"
          ? t("bot.explainRouteGeneralKnowledge")
          : data?.route === "CASUAL_CHAT"
            ? t("bot.explainRouteCasualChat")
            : undefined;

  return (
    <div className="space-y-3 text-sm">
      <p className="font-medium text-foreground">{t("bot.explainTitle")}</p>
      {(model || routeLabel || scheduleSourceCount > 0 || webSourceCount > 0 || fileNames.length > 0) && (
        <ul className="space-y-1.5 break-words text-muted-foreground">
          {model && (
            <li>
              <span className="font-medium text-foreground">{t("bot.explainModel")}:</span> {model}
            </li>
          )}
          {routeLabel && (
            <li>
              <span className="font-medium text-foreground">{t("bot.explainRoute")}:</span> {routeLabel}
            </li>
          )}
          {scheduleSourceCount > 0 && (
            <li>{t("bot.explainScheduleSources", { n: String(scheduleSourceCount) })}</li>
          )}
          {webSourceCount > 0 && (
            <li>{t("bot.explainWebSources", { n: String(webSourceCount) })}</li>
          )}
          {fileNames.length > 0 && (
            <li>
              {t("bot.explainFiles")} {fileNames.join(", ")}
            </li>
          )}
        </ul>
      )}
      {data?.memoryUsed === true && (
        <p className="text-muted-foreground">{t("bot.explainMemoryUsed")}</p>
      )}
      {data?.memoryUsed === false && (
        <p className="text-muted-foreground">{t("bot.explainMemoryNotUsed")}</p>
      )}
      <p className="text-xs leading-relaxed text-muted-foreground">{t("bot.explainFallible")}</p>
      <Link
        to="/profile"
        className="inline-flex min-h-9 items-center text-xs font-medium text-accent-link underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {t("bot.explainMemorySettings")}
      </Link>
    </div>
  );
}
