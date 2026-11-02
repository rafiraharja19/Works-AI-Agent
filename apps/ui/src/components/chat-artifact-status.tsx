import { useI18n, type TranslationKey } from "@/lib/i18n";

type StatusValue = "pending" | "active" | "completed" | "failed";
type StatusItemData = { label: string; status: StatusValue; detail?: string };
type StatusArtifactData = { items: StatusItemData[] };

function isStatusArtifact(artifact: Record<string, unknown>): artifact is StatusArtifactData {
  const validValues: StatusValue[] = ["pending", "active", "completed", "failed"];
  return (
    Array.isArray(artifact.items) &&
    artifact.items.length > 0 &&
    artifact.items.every((item) => {
      if (typeof item !== "object" || item === null) return false;
      const v = item as Record<string, unknown>;
      return (
        typeof v.label === "string" &&
        typeof v.status === "string" &&
        validValues.includes(v.status as StatusValue)
      );
    })
  );
}

const STATUS_STYLE: Record<StatusValue, { dot: string; labelKey: TranslationKey }> = {
  pending: { dot: "bg-status-warning", labelKey: "bot.artifactStatusPending" },
  active: { dot: "bg-status-info", labelKey: "bot.artifactStatusActive" },
  completed: { dot: "bg-status-success", labelKey: "bot.artifactStatusCompleted" },
  failed: { dot: "bg-status-danger", labelKey: "bot.artifactStatusFailed" },
};

export function ChatArtifactStatus({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  if (!isStatusArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  return (
    <div className="space-y-2">
      {artifact.items.map((item, index) => {
        const style = STATUS_STYLE[item.status];
        return (
          <div
            key={index}
            className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2"
          >
            <span
              className={`size-2.5 shrink-0 rounded-full ${style.dot}`}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-body text-foreground">{item.label}</p>
              {item.detail && (
                <p className="truncate text-footnote text-muted-foreground">{item.detail}</p>
              )}
            </div>
            <span className="shrink-0 font-mono text-footnote uppercase tracking-wide text-muted-foreground">
              {t(style.labelKey)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
