/**
 * Kontrak tipe murni WorkspaceLayoutModel (Fase 33.1, docs/ARCHITECTURE.md §15.2 & §15.6).
 * Tanpa ketergantungan React atau DOM agar dapat diuji murni dan dipakai lintas permukaan UI.
 */

export const WORKSPACE_TAB_KINDS = [
  "chat",
  "bot-chat",
  "side-chat",
  "terminal",
  "browser",
  "file-preview",
  "bot-settings",
] as const;

export type WorkspaceTabKind = (typeof WORKSPACE_TAB_KINDS)[number];

export const WORKSPACE_TAB_STATUSES = [
  "idle",
  "running",
  "working",
  "waiting",
  "question", "approval",
  "unread",
  "done",
] as const;

export type WorkspaceTabStatus = (typeof WORKSPACE_TAB_STATUSES)[number];

/** 6 pilihan warna tab (§15.2.4) dipetakan ke nama semantik agar komponen UI memakai token, bukan hex mentah. */
export const WORKSPACE_TAB_COLORS = [null, "blue", "green", "yellow", "red", "purple"] as const;

export type WorkspaceTabColor = (typeof WORKSPACE_TAB_COLORS)[number];

export const WORKSPACE_SHELL_IDS = ["pwsh", "cmd", "git-bash", "wsl", "agent-cli"] as const;

export type WorkspaceShellId = (typeof WORKSPACE_SHELL_IDS)[number];

export const WORKSPACE_BUILT_IN_PRESETS = ["1", "2x1", "1x2", "1+3", "2x2", "4x1"] as const;

export type WorkspaceBuiltInPreset = (typeof WORKSPACE_BUILT_IN_PRESETS)[number];

export const WORKSPACE_PRESETS = [...WORKSPACE_BUILT_IN_PRESETS, "custom"] as const;

export type WorkspacePreset = (typeof WORKSPACE_PRESETS)[number];

export type SplitDirection = "horizontal" | "vertical";

export type SplitEdge = "left" | "right" | "top" | "bottom";

export interface WorkspaceTab {
  id: string;
  kind: WorkspaceTabKind;
  title: string;
  customTitle?: string;
  isPinned: boolean;
  isPinnedHome?: boolean;
  color: WorkspaceTabColor;
  status: WorkspaceTabStatus;
  /** True saat dipulihkan aman (O-3) untuk tab terminal dan browser sebelum diaktifkan pemilik. */
  dormant?: boolean;
  conversationId?: string;
  sideChatId?: string;
  botId?: string;
  providerId?: string;
  botAvatarUrl?: string;
  shellId?: WorkspaceShellId;
  agentCliId?: string;
  url?: string;
  filePath?: string;
  /** Tab sementara (34.18c, hanya tab berkas): nama miring, diganti berkas berikutnya di grup yang sama. */
  isPreview?: boolean;
}

export interface TabGroup {
  id: string;
  tabs: WorkspaceTab[];
  activeTabId: string | null;
  /** Urutan MRU: elemen terakhir adalah tab paling baru dipakai. */
  recentTabIds: string[];
}

export type TabGroupLayoutNode =
  | { type: "leaf"; groupId: string }
  | {
      type: "split";
      direction: SplitDirection;
      ratios: number[];
      children: TabGroupLayoutNode[];
    };

export interface WorkspaceLayoutModel {
  version: 1;
  root: TabGroupLayoutNode;
  groups: Record<string, TabGroup>;
  activeGroupId: string;
  preset: WorkspacePreset;
  filledGroupId: string | null;
}

export interface OpenTabInput {
  id?: string;
  kind: WorkspaceTabKind;
  title?: string;
  customTitle?: string;
  isPinned?: boolean;
  isPinnedHome?: boolean;
  color?: WorkspaceTabColor;
  status?: WorkspaceTabStatus;
  dormant?: boolean;
  conversationId?: string;
  sideChatId?: string;
  botId?: string;
  providerId?: string;
  botAvatarUrl?: string;
  shellId?: WorkspaceShellId;
  agentCliId?: string;
  url?: string;
  filePath?: string;
  isPreview?: boolean;
}

export interface OpenTabOptions {
  groupId?: string;
  openParallel?: boolean;
  activate?: boolean;
  dedupe?: boolean;
  teamId?: string;
}

export interface SplitGroupOptions {
  position?: "before" | "after";
  newGroupId?: string;
  initialTab?: OpenTabInput;
  activateNewGroup?: boolean;
}

export interface CloseTabOptions {
  force?: boolean;
}

export interface WakeDormantOptions {
  status?: WorkspaceTabStatus;
  activate?: boolean;
}

export interface ExistingWorkspaceTargets {
  conversationIds?: ReadonlySet<string> | readonly string[];
  sideChatIds?: ReadonlySet<string> | readonly string[];
  botIds?: ReadonlySet<string> | readonly string[];
  filePaths?: ReadonlySet<string> | readonly string[];
}
