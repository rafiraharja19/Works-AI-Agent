import { useI18n } from "@/lib/i18n";

type ProgressItemData = { label: string; value: number; caption?: string };
type ProgressArtifactData = { items: ProgressItemData[] };

function isProgressArtifact(artifact: Record<string, unknown>): artifact is ProgressArtifactData {
  return (
    Array.isArray(artifact.items) &&
    artifact.items.length > 0 &&
    artifact.items.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Record<string, unknown>).label === "string" &&
        typeof (item as Record<string, unknown>).value === "number",
    )
  );
}

export function ChatArtifactProgress({ artifact }: { artifact: Record<string, unknown> }) {
  const { t } = useI18n();
  if (!isProgressArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{t("bot.artifactInvalid")}</p>;
  }

  return (
    <div className="space-y-4">
      {artifact.items.map((item, index) => {
        const clamped = Math.min(100, Math.max(0, item.value));
        return (
          <div key={index}>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-body">
              <span className="text-foreground">{item.label}</span>
              <span className="font-mono text-footnote text-muted-foreground">
                {Math.round(clamped)}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={clamped}
              aria-label={item.label}
              className="h-2 w-full overflow-hidden rounded-full bg-secondary"
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-(--duration-base) ease-(--ease-standard)"
                style={{ width: `${clamped}%` }}
              />
            </div>
            {item.caption && (
              <p className="mt-1 text-footnote text-muted-foreground">{item.caption}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
