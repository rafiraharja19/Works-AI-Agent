import { useEffect, useState } from "react";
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
import { FileTypeIcon } from "@/components/file-type-icon";
import { BrandLogo, ProviderLogo } from "@/components/provider-logo";
import { domainInitial, faviconUrl, loadLocalFavicon } from "@/lib/favicon-cache";
import {
  extractBrowserHostname,
  extractPublicHttpsHostname,
  sanitizeBotAvatarUrl,
  type WorkspaceShellId,
  type WorkspaceTabColor,
  type WorkspaceTabKind,
  type WorkspaceTabStatus,
} from "@/lib/workspace";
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

const BROWSER_INITIAL_TINTS = [
  "bg-accent-soft text-accent",
  "bg-status-warning-bg text-status-warning-text",
  "bg-status-success-bg text-status-success-text",
  "bg-status-danger-bg text-status-danger-text",
  "bg-status-info-bg text-status-info-text",
] as const;

function tintForHostname(hostname: string): string {
  let hash = 0;
  for (let i = 0; i < hostname.length; i += 1) {
    hash += hostname.charCodeAt(i);
  }
  return BROWSER_INITIAL_TINTS[hash % BROWSER_INITIAL_TINTS.length]!;
}

function resolveFileIconName(filePath?: string, title?: string): string | null {
  const candidates = [filePath, title];
  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const base = trimmed.split(/[\\/]/).filter(Boolean).pop() ?? "";
    if (!base) continue;
    if (base.toLowerCase() === ".env" || /\.[a-z0-9]{1,8}$/i.test(base)) {
      return base;
    }
  }
  return null;
}

const TAB_COLOR_DOT_CLASS: Record<Exclude<WorkspaceTabColor, null>, string> = {
  blue: "bg-status-info",
  green: "bg-status-success",
  yellow: "bg-status-warning",
  red: "bg-destructive",
  purple: "bg-status-pro",
};

export const TAB_STATUS_LABELS: Record<Exclude<WorkspaceTabStatus, "idle">, string> = {
  running: "Working",
  working: "Working",
  waiting: "Waiting for answer",
  question: "Waiting for answer",
  unread: "Unread",
  done: "Done",
};

const STATUS_DOT_META: Record<
  Exclude<WorkspaceTabStatus, "idle">,
  { label: string; className: string }
> = {
  running: {
    label: TAB_STATUS_LABELS.running,
    className: "workspace-tab-working bg-status-warning",
  },
  working: {
    label: TAB_STATUS_LABELS.working,
    className: "workspace-tab-working bg-status-warning",
  },
  waiting: {
    label: TAB_STATUS_LABELS.waiting,
    className: "bg-chart-2",
  },
  question: {
    label: TAB_STATUS_LABELS.question,
    className: "bg-chart-2",
  },
  unread: {
    label: TAB_STATUS_LABELS.unread,
    className: "bg-status-info",
  },
  done: {
    label: TAB_STATUS_LABELS.done,
    className: "bg-status-success",
  },
};

export type WorkspaceTabIconProps = {
  kind: WorkspaceTabKind;
  providerId?: string;
  botAvatarUrl?: string;
  shellId?: WorkspaceShellId;
  agentCliId?: string;
  url?: string;
  dormant?: boolean;
  filePath?: string;
  title?: string;
  className?: string;
};

export function WorkspaceTabIcon({
  kind,
  providerId,
  botAvatarUrl,
  shellId,
  agentCliId,
  url,
  dormant,
  filePath,
  title,
  className,
}: WorkspaceTabIconProps) {
  const safeAvatarUrl =
    kind === "bot-chat" || kind === "bot-settings"
      ? sanitizeBotAvatarUrl(botAvatarUrl)
      : undefined;
  const [avatarFailed, setAvatarFailed] = useState(false);

  const isDormantBrowser = kind !== "browser" || dormant !== false;
  const browserHostname = !isDormantBrowser ? extractBrowserHostname(url) : null;
  const publicHttpsHost = !isDormantBrowser ? extractPublicHttpsHostname(url) : null;
  const [faviconSrc, setFaviconSrc] = useState<string | null>(null);
  const [faviconFailed, setFaviconFailed] = useState(false);

  useEffect(() => {
    setAvatarFailed(false);
  }, [safeAvatarUrl]);

  useEffect(() => {
    setFaviconSrc(null);
    setFaviconFailed(false);
    if (!publicHttpsHost) return;
    let cancelled = false;
    void loadLocalFavicon(faviconUrl(publicHttpsHost)).then((loaded) => {
      if (!cancelled && loaded) setFaviconSrc(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [publicHttpsHost]);

  if (kind === "chat") {
    if (providerId) {
      return <ProviderLogo providerId={providerId} fallbackVariant="initial" className={className} />;
    }
    return <Sparkles className={cn("shrink-0", className ?? "size-4")} aria-hidden="true" />;
  }

  if (kind === "bot-chat" && safeAvatarUrl) {
    if (avatarFailed) {
      return <Bot className={cn("shrink-0", className ?? "size-4")} aria-hidden="true" />;
    }
    return (
      <img
        data-tab-bot-avatar=""
        src={safeAvatarUrl}
        alt=""
        draggable={false}
        onError={() => setAvatarFailed(true)}
        className={cn("shrink-0 rounded-full object-cover", className ?? "size-4")}
      />
    );
  }

  if (kind === "bot-settings") {
    if (safeAvatarUrl && !avatarFailed) {
      return (
        <span
          data-tab-bot-settings-icon=""
          className={cn("relative inline-flex shrink-0 items-center justify-center", className ?? "size-4")}
        >
          <img
            data-tab-bot-avatar=""
            src={safeAvatarUrl}
            alt=""
            draggable={false}
            onError={() => setAvatarFailed(true)}
            className="size-full rounded-full object-cover"
          />
          <span
            data-tab-settings-badge=""
            className="absolute -right-0.5 -bottom-0.5 flex items-center justify-center rounded-full bg-background p-px"
          >
            <Settings className="size-2.5 text-foreground" aria-hidden="true" />
          </span>
        </span>
      );
    }
    return <Settings className={cn("shrink-0", className ?? "size-4")} aria-hidden="true" />;
  }

  if (kind === "terminal") {
    if (shellId === "pwsh") {
      return <BrandLogo name="powershell" className={className} />;
    }
    if (shellId === "git-bash") {
      return <BrandLogo name="git" className={className} />;
    }
    if (shellId === "wsl") {
      return <BrandLogo name="wsl" className={className} />;
    }
    if (shellId === "agent-cli" && agentCliId) {
      return (
        <BrandLogo
          name={agentCliId}
          className={className}
          fallback={<Terminal className={cn("shrink-0", className ?? "size-4")} aria-hidden="true" />}
        />
      );
    }
    return <Terminal className={cn("shrink-0", className ?? "size-4")} aria-hidden="true" />;
  }

  if (kind === "browser") {
    if (isDormantBrowser || !browserHostname) {
      return <Globe className={cn("shrink-0", className ?? "size-4")} aria-hidden="true" />;
    }
    if (faviconSrc && !faviconFailed) {
      return (
        <img
          data-tab-browser-favicon={browserHostname}
          src={faviconSrc}
          alt=""
          draggable={false}
          onError={() => setFaviconFailed(true)}
          className={cn("size-4 shrink-0 rounded-sm object-contain", className)}
        />
      );
    }
    return (
      <span
        data-tab-browser-initial={browserHostname}
        aria-hidden="true"
        className={cn(
          "inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-caption font-semibold uppercase leading-none",
          tintForHostname(browserHostname),
          className,
        )}
      >
        {domainInitial(browserHostname)}
      </span>
    );
  }

  if (kind === "file-preview") {
    const fileName = resolveFileIconName(filePath, title);
    if (fileName) {
      return <FileTypeIcon name={fileName} className={cn("h-4 w-auto shrink-0", className)} />;
    }
    return <FileText className={cn("shrink-0", className ?? "size-4")} aria-hidden="true" />;
  }

  const Icon = TAB_ICONS[kind];
  return <Icon className={cn("shrink-0", className ?? "size-4")} aria-hidden="true" />;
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
