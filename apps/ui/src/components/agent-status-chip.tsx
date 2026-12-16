import { Check, Circle, CircleHelp, Hand, Loader2, TriangleAlert, type LucideIcon } from "lucide-react";
import { agentStatusTitle, AGENT_STATUS_LABEL, useAgentStatus } from "@/lib/terminal/agent-status";
import type { AgentStatus } from "@/lib/api";
import { cn } from "@/lib/utils";

const META: Record<AgentStatus, { icon: LucideIcon; tone: string }> = {
  working: { icon: Loader2, tone: "bg-info-bg text-info" },
  idle: { icon: Circle, tone: "bg-surface-2 text-muted-foreground" },
  waiting: { icon: Hand, tone: "bg-warning-bg text-warning" },
  done: { icon: Check, tone: "bg-success-bg text-success" },
  error: { icon: TriangleAlert, tone: "bg-destructive text-destructive-foreground" },
  unknown: { icon: CircleHelp, tone: "bg-surface-2 text-muted-foreground" },
};

/**
 * Chip status agent (34.5c). Selalu ikon + teks aksesibel (bukan hanya warna); `compact` = ikon saja di pil tab
 * (teks lewat `aria-label` dan `title`). Tidak ada chip untuk tab tanpa status (bukan agent / PTY sudah keluar).
 * Bukan kontrol interaktif: area klik tab/baris rail yang memuatnya yang memenuhi target sentuh.
 */
export function AgentStatusChip({ tabId, compact = false, className }: { tabId: string; compact?: boolean; className?: string }) {
  const entry = useAgentStatus(tabId);
  if (!entry) return null;
  const { icon: Icon, tone } = META[entry.status];
  const label = AGENT_STATUS_LABEL[entry.status];
  return (
    <span
      role="status"
      data-agent-status={entry.status}
      data-agent-status-source={entry.source ?? "none"}
      aria-label={`Terminal agent status: ${label}`}
      title={agentStatusTitle(entry)}
      className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-caption", tone, className)}
    >
      <Icon className={cn("icon-sm shrink-0", entry.status === "working" && "motion-safe:animate-spin")} aria-hidden="true" />
      {compact ? null : <span>{label}</span>}
    </span>
  );
}
