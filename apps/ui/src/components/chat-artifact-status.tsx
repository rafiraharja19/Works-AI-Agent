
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

const STATUS_STYLE: Record<StatusValue, { dot: string; label: string }> = {
  pending: { dot: "bg-status-warning", label: "Pending" },
  active: { dot: "bg-status-info", label: "Active" },
  completed: { dot: "bg-status-success", label: "Completed" },
  failed: { dot: "bg-status-danger", label: "Failed" },
};

export function ChatArtifactStatus({ artifact }: { artifact: Record<string, unknown> }) {
  if (!isStatusArtifact(artifact)) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  return (
    // Baris menempel tepi kartu, dipisah garis rambut.
    <div className="in-data-chat-block-body:-mx-(--card-pad-x) in-data-chat-block-body:-my-(--card-pad-y)">
      {artifact.items.map((item, index) => {
        const style = STATUS_STYLE[item.status];
        return (
          <div
            key={index}
            className="flex min-h-11 items-center gap-2.5 border-border px-(--card-pad-x) py-2.25 not-first:border-t-[0.5px]"
          >
            <span className={`size-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-body text-foreground">{item.label}</p>
              {item.detail && (
                <p
                  className={`truncate text-footnote ${item.status === "failed" ? "text-status-danger-text" : "text-muted-foreground"}`}
                >
                  {item.detail}
                </p>
              )}
            </div>
            <span className="shrink-0 text-callout text-muted-foreground">{style.label}</span>
          </div>
        );
      })}
    </div>
  );
}
