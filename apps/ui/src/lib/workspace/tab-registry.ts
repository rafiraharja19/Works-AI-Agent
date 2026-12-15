/**
 * Registry deklaratif terpusat jenis tab workspace, preset shell, dan peluncur Agent CLI (Fase 33.4).
 * Murni tanpa ketergantungan React atau DOM; komponen UI memakai registry ini sebagai SSOT.
 */

import { SAFE_NEW_TAB_URL, sanitizeBrowserUrl, type StorageLike } from "./persistence";
import {
  WORKSPACE_TAB_KINDS,
  type OpenTabInput,
  type WorkspaceShellId,
  type WorkspaceTabKind,
} from "./types";

export type TabRegistryGroup = "create-row" | "bot-context" | "agent-cli" | "workspace";

export type TabRegistryAvailabilityContext = {
  isDesktop: boolean;
};

export type TabCreationContext = {
  isDesktop?: boolean;
  botId?: string;
  botName?: string;
  botAvatarUrl?: string;
  providerId?: string;
  conversationId?: string;
  sideChatId?: string;
  url?: string;
  filePath?: string;
  shellId?: WorkspaceShellId;
  agentCliId?: string;
  title?: string;
};

export type TabRegistryEntry = {
  id: string;
  kind: WorkspaceTabKind;
  label: string;
  group: TabRegistryGroup;
  shellId?: WorkspaceShellId;
  agentCliId?: string;
  defaultCreateRowVisible?: boolean;
  keywords?: readonly string[];
  isAvailable: (ctx: TabRegistryAvailabilityContext) => boolean;
  canCreate: (ctx?: TabCreationContext) => boolean;
  createDefault: (ctx?: TabCreationContext) => OpenTabInput;
};

export const CREATE_ROW_STORAGE_KEY = "works.workspaceCreateRow.v1";

export const DEFAULT_CREATE_ROW_IDS: readonly string[] = [
  "terminal:pwsh",
  "terminal:git-bash",
  "terminal:cmd",
  "terminal:wsl",
  "browser",
  "file-preview",
  "side-chat",
];

function baseFileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || "File preview";
}

function browserHostTitle(url: string): string {
  if (!url || url === SAFE_NEW_TAB_URL) return "Works browser";
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, "") || "Works browser";
  } catch {
    return "Works browser";
  }
}

const alwaysAvailable = () => true;
const desktopOnly = (ctx: TabRegistryAvailabilityContext) => ctx.isDesktop;

export const TAB_TYPE_REGISTRY: readonly TabRegistryEntry[] = [
  {
    id: "terminal:pwsh",
    kind: "terminal",
    label: "PowerShell",
    group: "create-row",
    shellId: "pwsh",
    defaultCreateRowVisible: true,
    keywords: ["powershell", "pwsh", "terminal", "shell"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "PowerShell",
      shellId: "pwsh",
      dormant: false,
    }),
  },
  {
    id: "terminal:git-bash",
    kind: "terminal",
    label: "Git Bash",
    group: "create-row",
    shellId: "git-bash",
    defaultCreateRowVisible: true,
    keywords: ["git", "bash", "terminal", "shell"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "Git Bash",
      shellId: "git-bash",
      dormant: false,
    }),
  },
  {
    id: "terminal:cmd",
    kind: "terminal",
    label: "Command prompt",
    group: "create-row",
    shellId: "cmd",
    defaultCreateRowVisible: false,
    keywords: ["cmd", "command", "prompt", "terminal", "shell"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "Command prompt",
      shellId: "cmd",
      dormant: false,
    }),
  },
  {
    id: "terminal:wsl",
    kind: "terminal",
    label: "WSL",
    group: "create-row",
    shellId: "wsl",
    defaultCreateRowVisible: false,
    keywords: ["wsl", "ubuntu", "linux", "terminal", "shell"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "WSL",
      shellId: "wsl",
      dormant: false,
    }),
  },
  {
    id: "browser",
    kind: "browser",
    label: "Works browser",
    group: "create-row",
    defaultCreateRowVisible: true,
    keywords: ["browser", "web", "url", "internet"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => {
      const url = ctx?.url ? sanitizeBrowserUrl(ctx.url) : SAFE_NEW_TAB_URL;
      return {
        kind: "browser",
        title: ctx?.title?.trim() || browserHostTitle(url),
        url,
        dormant: false,
      };
    },
  },
  {
    id: "file-preview",
    kind: "file-preview",
    label: "Open file",
    group: "create-row",
    defaultCreateRowVisible: true,
    keywords: ["file", "preview", "document", "pdf", "code"],
    isAvailable: alwaysAvailable,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "file-preview",
      title: ctx?.title?.trim() || (ctx?.filePath ? baseFileName(ctx.filePath) : "File preview"),
      ...(ctx?.filePath ? { filePath: ctx.filePath } : {}),
    }),
  },
  {
    id: "side-chat",
    kind: "side-chat",
    label: "Side chat",
    group: "create-row",
    defaultCreateRowVisible: true,
    keywords: ["side", "chat", "btw"],
    isAvailable: alwaysAvailable,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "side-chat",
      title: ctx?.title?.trim() || "Side chat",
      ...(ctx?.conversationId ? { conversationId: ctx.conversationId } : {}),
      ...(ctx?.sideChatId ? { sideChatId: ctx.sideChatId } : {}),
    }),
  },
  {
    id: "chat",
    kind: "chat",
    label: "New general chat",
    group: "bot-context",
    keywords: ["chat", "new", "general", "conversation"],
    isAvailable: alwaysAvailable,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "chat",
      title: ctx?.title?.trim() || "New chat",
      ...(ctx?.providerId ? { providerId: ctx.providerId } : {}),
    }),
  },
  {
    id: "bot-chat",
    kind: "bot-chat",
    label: "Bot chat",
    group: "bot-context",
    keywords: ["bot", "chat"],
    isAvailable: alwaysAvailable,
    canCreate: (ctx) => Boolean(ctx?.botId),
    createDefault: (ctx) => ({
      kind: "bot-chat",
      title: ctx?.title?.trim() || (ctx?.botName ? `${ctx.botName} chat` : "Bot chat"),
      ...(ctx?.botId ? { botId: ctx.botId } : {}),
      ...(ctx?.botAvatarUrl ? { botAvatarUrl: ctx.botAvatarUrl } : {}),
      ...(ctx?.providerId ? { providerId: ctx.providerId } : {}),
    }),
  },
  {
    id: "bot-settings",
    kind: "bot-settings",
    label: "Bot settings",
    group: "bot-context",
    keywords: ["bot", "settings", "configure"],
    isAvailable: alwaysAvailable,
    canCreate: (ctx) => Boolean(ctx?.botId),
    createDefault: (ctx) => ({
      kind: "bot-settings",
      title: ctx?.title?.trim() || (ctx?.botName ? `${ctx.botName} settings` : "Bot settings"),
      ...(ctx?.botId ? { botId: ctx.botId } : {}),
      ...(ctx?.botAvatarUrl ? { botAvatarUrl: ctx.botAvatarUrl } : {}),
    }),
  },
  {
    id: "terminal:agent-claude",
    kind: "terminal",
    label: "Claude Code",
    group: "agent-cli",
    shellId: "agent-cli",
    agentCliId: "claude",
    keywords: ["claude", "anthropic", "agent", "cli"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "Claude Code",
      shellId: "agent-cli",
      agentCliId: "claude",
      dormant: false,
    }),
  },
  {
    id: "terminal:agent-codex",
    kind: "terminal",
    label: "Codex",
    group: "agent-cli",
    shellId: "agent-cli",
    agentCliId: "codex",
    keywords: ["codex", "openai", "agent", "cli"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "Codex",
      shellId: "agent-cli",
      agentCliId: "codex",
      dormant: false,
    }),
  },
  {
    id: "terminal:agent-gemini",
    kind: "terminal",
    label: "Gemini CLI",
    group: "agent-cli",
    shellId: "agent-cli",
    agentCliId: "gemini",
    keywords: ["gemini", "google", "agent", "cli"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "Gemini CLI",
      shellId: "agent-cli",
      agentCliId: "gemini",
      dormant: false,
    }),
  },
  {
    id: "terminal:agent-hermes",
    kind: "terminal",
    label: "Hermes",
    group: "agent-cli",
    shellId: "agent-cli",
    agentCliId: "hermes",
    keywords: ["hermes", "agent", "cli"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "Hermes",
      shellId: "agent-cli",
      agentCliId: "hermes",
      dormant: false,
    }),
  },
  {
    id: "terminal:agent-openclaw",
    kind: "terminal",
    label: "OpenClaw",
    group: "agent-cli",
    shellId: "agent-cli",
    agentCliId: "openclaw",
    keywords: ["openclaw", "agent", "cli"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "OpenClaw",
      shellId: "agent-cli",
      agentCliId: "openclaw",
      dormant: false,
    }),
  },
  {
    id: "terminal",
    kind: "terminal",
    label: "Terminal",
    group: "workspace",
    shellId: "pwsh",
    keywords: ["terminal", "shell", "console"],
    isAvailable: desktopOnly,
    canCreate: () => true,
    createDefault: (ctx) => ({
      kind: "terminal",
      title: ctx?.title?.trim() || "PowerShell",
      shellId: ctx?.shellId ?? "pwsh",
      ...(ctx?.agentCliId ? { agentCliId: ctx.agentCliId } : {}),
      dormant: false,
    }),
  },
];

const REGISTRY_BY_ID = new Map<string, TabRegistryEntry>(
  TAB_TYPE_REGISTRY.map((entry) => [entry.id, entry]),
);

const CREATE_ROW_IDS = new Set(
  TAB_TYPE_REGISTRY.filter((entry) => entry.group === "create-row").map((entry) => entry.id),
);

export function getTabRegistryEntry(id: string): TabRegistryEntry | undefined {
  return REGISTRY_BY_ID.get(id);
}

export function getTabRegistryEntries(options?: {
  group?: TabRegistryGroup;
  isDesktop?: boolean;
}): TabRegistryEntry[] {
  const isDesktop = options?.isDesktop ?? true;
  return TAB_TYPE_REGISTRY.filter((entry) => {
    if (options?.group && entry.group !== options.group) return false;
    return entry.isAvailable({ isDesktop });
  });
}

export function registeredTabKinds(): WorkspaceTabKind[] {
  const seen = new Set<WorkspaceTabKind>();
  for (const entry of TAB_TYPE_REGISTRY) seen.add(entry.kind);
  return WORKSPACE_TAB_KINDS.filter((kind) => seen.has(kind));
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function loadCreateRowIds(storage: StorageLike | null = defaultStorage()): string[] {
  if (!storage) return [...DEFAULT_CREATE_ROW_IDS];
  try {
    const raw = storage.getItem(CREATE_ROW_STORAGE_KEY);
    if (!raw) return [...DEFAULT_CREATE_ROW_IDS];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_CREATE_ROW_IDS];
    const seen = new Set<string>();
    const valid: string[] = [];
    for (const item of parsed) {
      if (typeof item === "string" && CREATE_ROW_IDS.has(item) && !seen.has(item)) {
        seen.add(item);
        valid.push(item);
      }
    }
    return valid;
  } catch {
    return [...DEFAULT_CREATE_ROW_IDS];
  }
}

export function saveCreateRowIds(
  ids: readonly string[],
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return;
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const id of ids) {
    if (CREATE_ROW_IDS.has(id) && !seen.has(id)) {
      seen.add(id);
      valid.push(id);
    }
  }
  try {
    storage.setItem(CREATE_ROW_STORAGE_KEY, JSON.stringify(valid));
  } catch {
    /* abaikan penyimpanan penuh / mode privat */
  }
}

const PUBLIC_HOST_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export function isPublicFaviconHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return false;
  }
  if (IPV4_RE.test(host) || host.includes(":")) return false;
  return PUBLIC_HOST_RE.test(host);
}

export function extractBrowserHostname(rawUrl?: string): string | null {
  if (!rawUrl || rawUrl === SAFE_NEW_TAB_URL) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname.trim().toLowerCase().replace(/\.$/, "");
    return host || null;
  } catch {
    return null;
  }
}

export function extractPublicHttpsHostname(rawUrl?: string): string | null {
  if (!rawUrl || rawUrl === SAFE_NEW_TAB_URL) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.trim().toLowerCase().replace(/\.$/, "");
    return isPublicFaviconHostname(host) ? host : null;
  } catch {
    return null;
  }
}

const KNOWN_URL_TLDS = new Set([
  "com", "org", "net", "io", "dev", "ai", "app", "co", "edu", "gov",
  "me", "info", "xyz", "uk", "id", "de", "fr", "jp", "sh", "so", "to",
  "gg", "fm", "tv", "cc", "us", "ca", "au", "eu", "cloud", "tech", "site",
]);

export function detectOmniboxUrl(rawQuery: string): string | null {
  const trimmed = rawQuery.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    const safe = sanitizeBrowserUrl(trimmed);
    return safe === SAFE_NEW_TAB_URL ? null : safe;
  }

  if (/^localhost(?::\d+)?(?:\/.*)?$/i.test(trimmed)) {
    const safe = sanitizeBrowserUrl(`http://${trimmed}`);
    return safe === SAFE_NEW_TAB_URL ? null : safe;
  }

  if (trimmed.includes("\\") || /^[A-Za-z]:/.test(trimmed) || trimmed.startsWith("/")) {
    return null;
  }

  const hostPortPart = trimmed.split("/", 1)[0] ?? "";
  const hostOnly = hostPortPart.split(":", 1)[0]?.toLowerCase() ?? "";
  if (!PUBLIC_HOST_RE.test(hostOnly)) return null;

  const tld = hostOnly.slice(hostOnly.lastIndexOf(".") + 1);
  if (!KNOWN_URL_TLDS.has(tld) && !hostPortPart.includes(":")) return null;

  const safe = sanitizeBrowserUrl(`https://${trimmed}`);
  return safe === SAFE_NEW_TAB_URL ? null : safe;
}

export function detectOmniboxFilePath(rawQuery: string): string | null {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return null;
  if (detectOmniboxUrl(trimmed)) return null;

  const isWindowsAbs = /^[A-Za-z]:[\\/]/.test(trimmed);
  const isUnixOrUnc = /^(\\\\|\/|\.\/|\.\.\/|\.\\|\.\.\\)/.test(trimmed);
  const hasFileExt = /(?:^|[\\/])?[^\\/\s:]+\.[a-z0-9]{1,8}$/i.test(trimmed) || /(?:^|[\\/])\.env$/i.test(trimmed);

  if (isWindowsAbs || isUnixOrUnc || hasFileExt) {
    return trimmed;
  }
  return null;
}
