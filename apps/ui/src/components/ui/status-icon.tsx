import { CircleQuestionMark, Shield, TriangleAlert, type LucideIcon } from "lucide-react";
import type { HTMLAttributes } from "react";
import { statusLabel, type StatusState } from "@/lib/conversation-status";
import { cn } from "@/lib/utils";

const ICONS: Record<Exclude<StatusState, "idle" | "unread" | "working">, LucideIcon> = {
  approval: Shield,
  question: CircleQuestionMark,
  failed: TriangleAlert,
};

type StatusIconProps = HTMLAttributes<HTMLSpanElement> & {
  state: StatusState;
  count?: number;
  /** Semua kegagalan yang dihitung berasal dari batas anggaran. */
  budget?: boolean;
  /** `row` = 16 px di baris teks; `badge-*` = lencana di sudut avatar (induk harus `relative`). */
  size?: "row" | "badge-team" | "badge-bot";
  /** Team yang sedang terbuka: ikon perhatian diam, hanya ikon Bot yang bergerak. */
  still?: boolean;
};

/** Ikon status tunggal untuk sidebar, tab, Activity, dan arsip (rencana-ikon-status-sidebar §3). Gaya dan gerak di styles.css. */
export function StatusIcon({ state, count = 1, budget, size = "row", still, className, ...rest }: StatusIconProps) {
  if (state === "idle") return null;
  const label = statusLabel(state, count, { budget });
  const Icon = state === "unread" || state === "working" ? null : ICONS[state];
  return (
    <span
      {...rest}
      role="img"
      aria-label={label}
      title={label}
      data-status={state}
      className={cn("status-icon", `status-icon--${state}`, `status-icon--${size}`, still && "status-icon--still", className)}
    >
      {Icon ? (
        <span className="status-icon__glyph">
          <Icon aria-hidden="true" />
        </span>
      ) : state === "working" ? (
        <span aria-hidden="true" className="status-icon__bars">
          <span />
          <span />
          <span />
        </span>
      ) : (
        <span aria-hidden="true" className="status-icon__dot" />
      )}
    </span>
  );
}
