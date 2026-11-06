import { Shield } from "lucide-react";
import type { ToolActivityItem } from "@/lib/activity/model";

const TITLES = { allow_once: "Allowed once", allow_chat: "Allowed for this chat", deny: "Denied" } as const;

/** Baris datar "◯ Allowed once git push …" (mockup G4b) untuk tool call yang diminta izinnya; jawabannya dari backend (G4c), bukan memori UI. */
export function ApprovalRow({ item }: { item: ToolActivityItem }) {
  if (!item.approval) return null;
  const brief = item.target ?? item.summary;
  return (
    <p data-ask-summary="" data-approval-row="" className="flex min-h-8 items-center gap-2 px-1 activity-text text-muted-foreground">
      <Shield className="icon-sm shrink-0" aria-hidden="true" />
      <span>{TITLES[item.approval.decision] ?? "Answered"}</span>
      {brief ? <span className="min-w-0 truncate font-mono font-semibold text-foreground">{brief}</span> : null}
    </p>
  );
}
