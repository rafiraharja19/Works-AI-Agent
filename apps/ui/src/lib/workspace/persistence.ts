/**
 * Persistensi, validasi ketat, restore aman (O-3), dan pruning target WorkspaceLayoutModel (O-5).
 * Tanpa ketergantungan DOM langsung: menerima `StorageLike` agar teruji murni di Vitest.
 */

import {
  MAX_WORKSPACE_PANES,
  collectLeafGroupIds,
  createDefaultWorkspaceLayout,
  normalizeGroupTabsOrder,
  normalizeSplitRatios,
  sanitizeBotAvatarUrl,
  sanitizeProviderId,
} from "./model";
import {
  WORKSPACE_PRESETS,
  WORKSPACE_SHELL_IDS,
  WORKSPACE_TAB_COLORS,
  WORKSPACE_TAB_KINDS,
  WORKSPACE_TAB_STATUSES,
  type ExistingWorkspaceTargets,
  type TabGroup,
  type TabGroupLayoutNode,
  type WorkspaceLayoutModel,
  type WorkspacePreset,
  type WorkspaceShellId,
  type WorkspaceTab,
  type WorkspaceTabColor,
  type WorkspaceTabKind,
  type WorkspaceTabStatus,
} from "./types";

export const WORKSPACE_LAYOUT_STORAGE_KEY = "works.workspaceLayout.v1";
export const ACTIVE_TEAM_STORAGE_KEY = "works.activeTeamId.v1";
export const DEFAULT_TEAM_ID = "umum";
export const SAFE_NEW_TAB_URL = "works://new-tab";

export function normalizeTeamId(teamId?: string | null): string {
  if (typeof teamId !== "string") return DEFAULT_TEAM_ID;
  const trimmed = teamId.trim();
  return trimmed || DEFAULT_TEAM_ID;
}

export function workspaceLayoutStorageKey(teamId?: string | null): string {
  return `${WORKSPACE_LAYOUT_STORAGE_KEY}:${normalizeTeamId(teamId)}`;
}

const BOT_LAYOUT_PREFIX = "bot:";

/** Kunci susunan milik Bot di peta susunan, di samping id Team (38.13a). */
export const botLayoutKey = (botId: string) => `${BOT_LAYOUT_PREFIX}${botId}`;
export const isBotLayoutKey = (key: string) => key.startsWith(BOT_LAYOUT_PREFIX);

/** Team pemilik sebuah susunan; Bot yang tidak dikenal jatuh ke Team bawaan. */
export function teamIdOfLayout(key: string, teams: readonly { id: string; bots: readonly { id: string }[] }[]): string {
  if (!isBotLayoutKey(key)) return key;
  return teams.find((team) => team.bots.some((bot) => botLayoutKey(bot.id) === key))?.id ?? DEFAULT_TEAM_ID;
}

export type StorageLike = Pick<Storage, "getItem" | "setItem">;

const VALID_KINDS = new Set<string>(WORKSPACE_TAB_KINDS);
const VALID_STATUSES = new Set<string>(WORKSPACE_TAB_STATUSES);
const VALID_COLORS = new Set<WorkspaceTabColor>(WORKSPACE_TAB_COLORS);
const VALID_SHELLS = new Set<string>(WORKSPACE_SHELL_IDS);
const VALID_PRESETS = new Set<string>(WORKSPACE_PRESETS);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Sanitasi URL tab browser saat restore (O-3): hanya izinkan `http://`, `https://`, atau `works://new-tab`.
 * Skema berbahaya (`javascript:`, `file:`, `data:`, dll.) diganti bersih ke `works://new-tab`.
 */
export function sanitizeBrowserUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== "string") return SAFE_NEW_TAB_URL;
  if (hasControlChar(rawUrl)) return SAFE_NEW_TAB_URL;
  const trimmed = rawUrl.trim();
  if (!trimmed) return SAFE_NEW_TAB_URL;
  if (trimmed.toLowerCase() === SAFE_NEW_TAB_URL) return SAFE_NEW_TAB_URL;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    return SAFE_NEW_TAB_URL;
  }
  return SAFE_NEW_TAB_URL;
}

/** 34.9c: id tab agen buatan proses main (`agent-<12 hex>`). Tab agen tidak pernah disimpan atau dipulihkan: tanpa ini ia terbuka lagi sebagai tab pemilik. */
export const isAgentTabId = (id: string) => /^agent-[0-9a-f]{12}$/.test(id);

function parseTab(raw: unknown): WorkspaceTab | null {
  if (!isPlainRecord(raw)) return null;
  if (typeof raw.id !== "string" || !raw.id.trim()) return null;
  if (isAgentTabId(raw.id.trim())) return null;
  if (typeof raw.kind !== "string" || !VALID_KINDS.has(raw.kind)) return null;
  if (typeof raw.title !== "string" || !raw.title.trim()) return null;

  const kind = raw.kind as WorkspaceTabKind;
  const isPinnedHome = raw.isPinnedHome === true;
  const color = VALID_COLORS.has(raw.color as WorkspaceTabColor) ? (raw.color as WorkspaceTabColor) : null;
  const rawStatus = typeof raw.status === "string" && VALID_STATUSES.has(raw.status)
    ? (raw.status as WorkspaceTabStatus)
    : "idle";

  const tab: WorkspaceTab = {
    id: raw.id.trim(),
    kind,
    title: raw.title,
    isPinned: isPinnedHome ? true : raw.isPinned === true,
    color,
    status: rawStatus,
  };

  if (typeof raw.customTitle === "string" && raw.customTitle.trim()) {
    tab.customTitle = raw.customTitle.trim();
  }
  if (isPinnedHome) tab.isPinnedHome = true;
  if (typeof raw.conversationId === "string" && raw.conversationId.trim()) tab.conversationId = raw.conversationId;
  if (typeof raw.sideChatId === "string" && raw.sideChatId.trim()) tab.sideChatId = raw.sideChatId;
  if (typeof raw.botId === "string" && raw.botId.trim()) tab.botId = raw.botId;
  const providerId = sanitizeProviderId(raw.providerId);
  if (providerId) tab.providerId = providerId;
  const botAvatarUrl = sanitizeBotAvatarUrl(raw.botAvatarUrl);
  if (botAvatarUrl) tab.botAvatarUrl = botAvatarUrl;
  if (typeof raw.shellId === "string" && VALID_SHELLS.has(raw.shellId)) {
    tab.shellId = raw.shellId as WorkspaceShellId;
  }
  if (typeof raw.agentCliId === "string" && raw.agentCliId.trim()) tab.agentCliId = raw.agentCliId;
  if (typeof raw.filePath === "string" && raw.filePath.trim()) tab.filePath = raw.filePath;
  if (raw.isPreview === true && kind === "file-preview" && !tab.isPinned) tab.isPreview = true;

  // Aturan restore aman O-3: terminal tidak auto-run, browser tidak auto-reload.
  if (kind === "terminal") {
    tab.dormant = true;
    tab.status = "idle";
  } else if (kind === "browser") {
    tab.dormant = true;
    tab.status = "idle";
    tab.url = sanitizeBrowserUrl(raw.url);
  } else if (typeof raw.dormant === "boolean") {
    tab.dormant = raw.dormant;
  }

  return tab;
}

function parseGroup(expectedId: string, raw: unknown, seenTabIds: Set<string>): TabGroup | null {
  if (!isPlainRecord(raw)) return null;
  if (typeof raw.id !== "string" || raw.id !== expectedId) return null;
  if (!Array.isArray(raw.tabs)) return null;

  const parsedTabs: WorkspaceTab[] = [];
  for (const item of raw.tabs) {
    const tab = parseTab(item);
    if (!tab || seenTabIds.has(tab.id)) continue;
    seenTabIds.add(tab.id);
    parsedTabs.push(tab);
  }

  const tabs = normalizeGroupTabsOrder(parsedTabs);
  const validTabIds = new Set(tabs.map((t) => t.id));

  const recentTabIds: string[] = [];
  const seenRecent = new Set<string>();
  if (Array.isArray(raw.recentTabIds)) {
    for (const id of raw.recentTabIds) {
      if (typeof id === "string" && validTabIds.has(id) && !seenRecent.has(id)) {
        seenRecent.add(id);
        recentTabIds.push(id);
      }
    }
  }

  let activeTabId: string | null = null;
  if (typeof raw.activeTabId === "string" && validTabIds.has(raw.activeTabId)) {
    activeTabId = raw.activeTabId;
  } else if (tabs.length > 0) {
    activeTabId = recentTabIds[recentTabIds.length - 1] ?? tabs[0]!.id;
  }

  return {
    id: expectedId,
    tabs,
    activeTabId,
    recentTabIds,
  };
}

function parseLayoutNode(
  raw: unknown,
  groups: Record<string, TabGroup>,
  seenLeaves: Set<string>,
): TabGroupLayoutNode | null {
  if (!isPlainRecord(raw)) return null;

  if (raw.type === "leaf") {
    if (typeof raw.groupId !== "string" || !groups[raw.groupId]) return null;
    if (seenLeaves.has(raw.groupId)) return null;
    seenLeaves.add(raw.groupId);
    return { type: "leaf", groupId: raw.groupId };
  }

  if (raw.type === "split") {
    if (raw.direction !== "horizontal" && raw.direction !== "vertical") return null;
    if (!Array.isArray(raw.children) || raw.children.length < 2) return null;
    if (!Array.isArray(raw.ratios) || raw.ratios.length !== raw.children.length) return null;

    const validNumbers = raw.ratios.every((r) => typeof r === "number" && Number.isFinite(r) && r > 0);
    if (!validNumbers) return null;

    const children: TabGroupLayoutNode[] = [];
    for (const childRaw of raw.children) {
      const child = parseLayoutNode(childRaw, groups, seenLeaves);
      if (!child) return null;
      children.push(child);
    }

    return {
      type: "split",
      direction: raw.direction,
      ratios: normalizeSplitRatios(raw.ratios as number[], raw.direction),
      children,
    };
  }

  return null;
}

export function serializeWorkspaceLayout(model: WorkspaceLayoutModel): string {
  const groups: Record<string, TabGroup> = {};
  for (const [id, group] of Object.entries(model.groups)) {
    const tabs = group.tabs.filter((tab) => !isAgentTabId(tab.id));
    const recentTabIds = group.recentTabIds.filter((tabId) => !isAgentTabId(tabId));
    const activeTabId = group.activeTabId && !isAgentTabId(group.activeTabId) ? group.activeTabId : (recentTabIds[recentTabIds.length - 1] ?? tabs[0]?.id ?? null);
    groups[id] = { ...group, tabs, recentTabIds, activeTabId };
  }
  return JSON.stringify({ ...model, groups });
}

/**
 * Memvalidasi JSON tersimpan dan memulihkan WorkspaceLayoutModel dengan aturan restore aman (O-3).
 * Mengembalikan layout default bersih bila JSON rusak atau melanggar invarian struktur.
 */
export function deserializeWorkspaceLayout(raw: string | null | undefined): WorkspaceLayoutModel {
  if (typeof raw !== "string" || !raw.trim()) {
    return createDefaultWorkspaceLayout();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return createDefaultWorkspaceLayout();
  }

  if (!isPlainRecord(parsed) || parsed.version !== 1 || !isPlainRecord(parsed.groups)) {
    return createDefaultWorkspaceLayout();
  }

  const seenTabIds = new Set<string>();
  const groups: Record<string, TabGroup> = {};
  for (const [groupId, groupRaw] of Object.entries(parsed.groups)) {
    const group = parseGroup(groupId, groupRaw, seenTabIds);
    if (!group) return createDefaultWorkspaceLayout();
    groups[groupId] = group;
  }

  const seenLeaves = new Set<string>();
  const root = parseLayoutNode(parsed.root, groups, seenLeaves);
  if (!root) return createDefaultWorkspaceLayout();

  const visibleLeaves = collectLeafGroupIds(root);
  if (visibleLeaves.length < 1 || visibleLeaves.length > MAX_WORKSPACE_PANES) {
    return createDefaultWorkspaceLayout();
  }

  const activeGroupId = typeof parsed.activeGroupId === "string" && visibleLeaves.includes(parsed.activeGroupId)
    ? parsed.activeGroupId
    : visibleLeaves[0]!;

  const preset: WorkspacePreset = typeof parsed.preset === "string" && VALID_PRESETS.has(parsed.preset)
    ? (parsed.preset as WorkspacePreset)
    : visibleLeaves.length === 1
      ? "1"
      : "custom";

  const filledGroupId =
    visibleLeaves.length > 1 &&
    typeof parsed.filledGroupId === "string" &&
    visibleLeaves.includes(parsed.filledGroupId)
      ? parsed.filledGroupId
      : null;

  return {
    version: 1,
    root,
    groups,
    activeGroupId,
    preset,
    filledGroupId,
  };
}

function resolveDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadActiveTeamId(storage?: StorageLike): string {
  const store = storage ?? resolveDefaultStorage();
  if (!store) return DEFAULT_TEAM_ID;
  try {
    return normalizeTeamId(store.getItem(ACTIVE_TEAM_STORAGE_KEY));
  } catch {
    return DEFAULT_TEAM_ID;
  }
}

export function saveActiveTeamId(teamId: string, storage?: StorageLike): boolean {
  const store = storage ?? resolveDefaultStorage();
  if (!store) return false;
  try {
    store.setItem(ACTIVE_TEAM_STORAGE_KEY, normalizeTeamId(teamId));
    return true;
  } catch {
    return false;
  }
}

export function loadWorkspaceLayout(storage?: StorageLike, teamId?: string): WorkspaceLayoutModel {
  const store = storage ?? resolveDefaultStorage();
  if (!store) return createDefaultWorkspaceLayout();
  const normalizedTeamId = normalizeTeamId(teamId);
  const key = workspaceLayoutStorageKey(normalizedTeamId);
  try {
    let raw = store.getItem(key);
    // Migrasi satu kali: salin kunci lama ke Team bawaan "umum", biarkan kunci lama utuh sebagai cadangan rollback.
    if ((!raw || !raw.trim()) && normalizedTeamId === DEFAULT_TEAM_ID) {
      const legacyRaw = store.getItem(WORKSPACE_LAYOUT_STORAGE_KEY);
      if (legacyRaw && legacyRaw.trim()) {
        raw = legacyRaw;
        try {
          store.setItem(key, legacyRaw);
        } catch {
          // Storage read-only/penuh: tetap pulihkan dari nilai legacy di memori.
        }
      }
    }
    return deserializeWorkspaceLayout(raw);
  } catch {
    return createDefaultWorkspaceLayout();
  }
}

export function saveWorkspaceLayout(
  model: WorkspaceLayoutModel,
  storage?: StorageLike,
  teamId?: string,
): boolean {
  const store = storage ?? resolveDefaultStorage();
  if (!store) return false;
  try {
    store.setItem(workspaceLayoutStorageKey(teamId), serializeWorkspaceLayout(model));
    return true;
  } catch {
    return false;
  }
}

function toSet(input: ReadonlySet<string> | readonly string[] | undefined): ReadonlySet<string> | null {
  if (input === undefined) return null;
  return input instanceof Set ? input : new Set(input);
}

function isTabTargetMissing(
  tab: WorkspaceTab,
  sets: {
    conversations: ReadonlySet<string> | null;
    sideChats: ReadonlySet<string> | null;
    bots: ReadonlySet<string> | null;
    files: ReadonlySet<string> | null;
  },
): boolean {
  switch (tab.kind) {
    case "chat":
      return Boolean(sets.conversations && tab.conversationId && !sets.conversations.has(tab.conversationId));
    case "bot-chat":
      if (sets.bots && tab.botId && !sets.bots.has(tab.botId)) return true;
      if (sets.conversations && tab.conversationId && !sets.conversations.has(tab.conversationId)) return true;
      return false;
    case "side-chat":
      if (sets.sideChats && tab.sideChatId && !sets.sideChats.has(tab.sideChatId)) return true;
      if (sets.conversations && tab.conversationId && !sets.conversations.has(tab.conversationId)) return true;
      return false;
    case "file-preview":
      return Boolean(sets.files && tab.filePath && !sets.files.has(tab.filePath));
    case "bot-settings":
      return Boolean(sets.bots && tab.botId && !sets.bots.has(tab.botId));
    case "terminal":
    case "browser":
      return false;
  }
}

/** Membuang tab dengan target DB/disk yang sudah hilang sambil menjaga layout dan MRU tetap valid. */
export function pruneMissingTargets(
  model: WorkspaceLayoutModel,
  existing: ExistingWorkspaceTargets,
): WorkspaceLayoutModel {
  const sets = {
    conversations: toSet(existing.conversationIds),
    sideChats: toSet(existing.sideChatIds),
    bots: toSet(existing.botIds),
    files: toSet(existing.filePaths),
  };

  let anyChanged = false;
  const nextGroups: Record<string, TabGroup> = {};

  for (const [groupId, group] of Object.entries(model.groups)) {
    const keptTabs = group.tabs.filter((tab) => !isTabTargetMissing(tab, sets));
    if (keptTabs.length === group.tabs.length) {
      nextGroups[groupId] = group;
      continue;
    }

    anyChanged = true;
    const keptIds = new Set(keptTabs.map((t) => t.id));
    const recentTabIds = group.recentTabIds.filter((id) => keptIds.has(id));
    let activeTabId = group.activeTabId && keptIds.has(group.activeTabId) ? group.activeTabId : null;
    if (!activeTabId && keptTabs.length > 0) {
      activeTabId = recentTabIds[recentTabIds.length - 1] ?? keptTabs[0]!.id;
    }

    nextGroups[groupId] = {
      ...group,
      tabs: keptTabs,
      activeTabId,
      recentTabIds,
    };
  }

  return anyChanged ? { ...model, groups: nextGroups } : model;
}
