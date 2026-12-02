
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
  if (!isProgressArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  return (
    // Baris menempel tepi kartu, dipisah garis rambut.
    <div className="in-data-chat-block-body:-mx-(--card-pad-x) in-data-chat-block-body:-my-(--card-pad-y)">
      {artifact.items.map((item, index) => {
        const clamped = Math.min(100, Math.max(0, item.value));
        return (
          <div key={index} className="border-border px-(--card-pad-x) py-(--card-pad-y) not-first:border-t-[0.5px]">
            <div className="flex items-baseline justify-between gap-2 text-body">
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
              className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
            >
              <div
                className="h-full bg-accent transition-[width] duration-(--duration-base) ease-(--ease-standard)"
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
