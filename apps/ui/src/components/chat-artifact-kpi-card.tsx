import { Minus, TrendingDown, TrendingUp } from "lucide-react";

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
  up: { Icon: TrendingUp, className: "text-status-success-text" },
  down: { Icon: TrendingDown, className: "text-status-danger-text" },
  neutral: { Icon: Minus, className: "text-muted-foreground" },
};

export function ChatArtifactKpiCard({ artifact }: { artifact: Record<string, unknown> }) {
  if (!isKpiCardArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  return (
    // Menempel tepi kartu. Tiap sel bergaris kiri dan atas; grid digeser 0,5 px supaya garis di tepi luar terpotong, berapa pun jumlah selnya.
    <div className="in-data-chat-block-body:-mx-(--card-pad-x) in-data-chat-block-body:-my-(--card-pad-y) overflow-hidden">
      <div
        className={`-mt-[0.5px] -ml-[0.5px] grid ${artifact.items.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
      >
        {artifact.items.map((item, index) => {
          const trend = item.trend ? TREND_STYLE[item.trend] : null;
          return (
            <div key={index} className="min-w-0 border-t-[0.5px] border-l-[0.5px] border-border px-(--card-pad-x) py-3">
              <p className="text-footnote text-muted-foreground">{item.label}</p>
              <p className="mt-0.5 text-title font-semibold tabular-nums text-foreground">{item.value}</p>
              {item.change && trend && (
                <p className={`mt-0.5 flex items-center gap-1 text-footnote ${trend.className}`}>
                  <trend.Icon className="icon-sm" aria-hidden="true" />
                  {item.change}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
