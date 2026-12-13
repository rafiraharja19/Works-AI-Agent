import {
  Bot,
  FileText,
  Globe,
  MessageSquare,
  Settings,
  Sparkles,
  Terminal,
  type LucideIcon,
} from "lucide-react";
import type { WorkspaceTabColor, WorkspaceTabKind, WorkspaceTabStatus } from "@/lib/workspace";
import { cn } from "@/lib/utils";

const TAB_ICONS: Record<WorkspaceTabKind, LucideIcon> = {
  chat: Sparkles,
  "bot-chat": Bot,
  "side-chat": MessageSquare,
  terminal: Terminal,
  browser: Globe,
  "file-preview": FileText,
  "bot-settings": Settings,
};


const TAB_COLOR_DOT_CLASS: Record<Exclude<WorkspaceTabColor, null>, string> = {
  blue: "bg-status-info",
  green: "bg-status-success",
  yellow: "bg-status-warning",
  red: "bg-destructive",
  purple: "bg-status-pro",
};

const STATUS_DOT_META: Record<
  Exclude<WorkspaceTabStatus, "idle">,
  { label: string; className: string }
> = {
  running: {
    label: "Working",
    className: "workspace-tab-working bg-status-warning",
  },
  working: {
    label: "Working",
    className: "workspace-tab-working bg-status-warning",
  },
  waiting: {
    label: "Waiting for answer",
    className: "bg-chart-2",
  },
  question: {
    label: "Waiting for answer",
    className: "bg-chart-2",
  },
  unread: {
    label: "Unread",
    className: "bg-status-info",
  },
  done: {
    label: "Done",
    className: "bg-status-success",
  },
};

export function WorkspaceTabIcon({ kind, className }: { kind: WorkspaceTabKind; className?: string }) {
  const Icon = TAB_ICONS[kind];
  return <Icon className={cn("icon-sm shrink-0", className)} aria-hidden="true" />;
}

export function WorkspaceTabColorDot({ color }: { color: WorkspaceTabColor }) {
  if (!color) return null;
  return (
    <span
      aria-hidden="true"
      data-tab-color={color}
      className={cn("size-1.5 shrink-0 rounded-full", TAB_COLOR_DOT_CLASS[color])}
    />
  );
}

export function WorkspaceTabStatusDot({ status }: { status: WorkspaceTabStatus }) {
  if (status === "idle") return null;
  const meta = STATUS_DOT_META[status];
  return (
    <span
      aria-hidden="true"
      title={meta.label}
      data-tab-status={status}
      className={cn("size-1.5 shrink-0 rounded-full", meta.className)}
    />
  );
}
