import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { useI18n } from "@/lib/i18n";

type KpiItemData = {
  label: string;
  value: string;
  change?: string;
  trend?: "up" | "down" | "neutral";
};
type KpiCardArtifactData = { items: KpiItemData[] };

function isKpiCardArtifact(artifact: Record<string, unknown>): artifact is KpiCardArtifactData {
  return (
    Array.isArray(artifact.items) &&
    artifact.items.length > 0 &&
    artifact.items.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Record<string, unknown>).label === "string" &&
        typeof (item as Record<string, unknown>).value === "string",
    )
  );
}

const TREND_STYLE = {
  up: { Icon: TrendingUp, className: "text-status-success" },
  down: { Icon: TrendingDown, className: "text-status-danger" },
  neutral: { Icon: Minus, className: "text-muted-foreground" },
};

export function ChatArtifactKpiCard({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  if (!isKpiCardArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  return (
    <div
      className={`grid gap-3 ${artifact.items.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
    >
      {artifact.items.map((item, index) => {
        const trend = item.trend ? TREND_STYLE[item.trend] : null;
        return (
          <div key={index} className="rounded-lg border border-border bg-background p-3">
            <p className="text-footnote text-muted-foreground">{item.label}</p>
            <p className="mt-1 text-title font-semibold text-foreground">{item.value}</p>
            {item.change && trend && (
              <p className={`mt-1 flex items-center gap-1 text-footnote font-semibold ${trend.className}`}>
                <trend.Icon className="size-3.5" aria-hidden="true" />
                {item.change}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
