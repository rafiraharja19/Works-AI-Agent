/**
 * Fungsi murni immutable untuk manipulasi WorkspaceLayoutModel (Fase 33.1).
 * Mengatur tab, MRU, PinnedHome, split pane (maksimal 4 pane, O-4), resize, swap, fill, dan preset kolase.
 */

import {
  WORKSPACE_TAB_COLORS,
  WORKSPACE_TAB_STATUSES,
  type CloseTabOptions,
  type OpenTabInput,
  type OpenTabOptions,
  type SplitDirection,
  type SplitEdge,
  type SplitGroupOptions,
  type TabGroup,
  type TabGroupLayoutNode,
  type WakeDormantOptions,
  type WorkspaceBuiltInPreset,
  type WorkspaceLayoutModel,
  type WorkspaceTab,
  type WorkspaceTabColor,
  type WorkspaceTabStatus,
} from "./types";

export const MAX_WORKSPACE_PANES = 4;
export const MIN_SPLIT_RATIO_HORIZONTAL = 0.14;
export const MIN_SPLIT_RATIO_VERTICAL = 0.18;
export const DEFAULT_GROUP_ID = "g0";

const ALLOWED_COLORS = new Set<WorkspaceTabColor>(WORKSPACE_TAB_COLORS);
const ALLOWED_STATUSES = new Set<WorkspaceTabStatus>(WORKSPACE_TAB_STATUSES);
const SAFE_DATA_IMAGE_URL = /^data:image\/(?:png|jpe?g|gif|webp|avif);(?:[a-z0-9=+.-]+;)*base64,[A-Za-z0-9+/=]+$/i;

function hasUnsafeControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

export function sanitizeProviderId(raw: unknown): string | undefined {
  if (typeof raw !== "string" || hasUnsafeControlChar(raw)) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return undefined;
  return trimmed;
}

/**
 * Sanitasi URL avatar bot pada chip tab (poin 3 / 2A): tolak skema berbahaya seperti `javascript:` / `file:`;
 * hanya izinkan path lokal relatif/root (`/...`, `./...`, `assets/...`), `http(s)://`, `app://`, atau `data:image/*`.
 */
export function sanitizeBotAvatarUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== "string" || hasUnsafeControlChar(rawUrl)) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if ((trimmed.startsWith("/") && !trimmed.startsWith("//")) || trimmed.startsWith("./") || trimmed.startsWith("assets/")) {
    return trimmed;
  }
  if (SAFE_DATA_IMAGE_URL.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "app:") {
      return parsed.href;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function baseFileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || "File preview";
}

function defaultTitleForTab(input: OpenTabInput): string {
  if (input.title && input.title.trim()) return input.title.trim();
  switch (input.kind) {
    case "chat":
      return "New chat";
    case "bot-chat":
      return input.isPinnedHome ? "Bot home" : "Bot chat";
    case "side-chat":
      return "Side chat";
    case "terminal":
      if (input.shellId === "git-bash") return "Git bash";
      if (input.shellId === "cmd") return "Command prompt";
      if (input.shellId === "wsl") return "WSL";
      if (input.shellId === "agent-cli") return input.agentCliId?.trim() || "CLI agent";
      return "PowerShell";
    case "browser":
      return "Works browser";
    case "file-preview":
      return input.filePath ? baseFileName(input.filePath) : "File preview";
    case "bot-settings":
      return "Bot settings";
  }
}

function generateTabSuffix(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10).padEnd(8, "0");
}

function sanitizeTabTeamPrefix(teamId?: string): string | null {
  if (typeof teamId !== "string") return null;
  const slug = teamId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || null;
}

export function nextTabId(model: WorkspaceLayoutModel, teamId?: string): string {
  const used = new Set<string>();
  for (const group of Object.values(model.groups)) {
    for (const tab of group.tabs) used.add(tab.id);
  }
  const prefix = sanitizeTabTeamPrefix(teamId);
  let candidate = "";
  do {
    const suffix = generateTabSuffix();
    candidate = prefix ? `t-${prefix}-${suffix}` : `tab-${suffix}`;
  } while (used.has(candidate));
  return candidate;
}

function nextGroupId(model: WorkspaceLayoutModel): string {
  const used = new Set(Object.keys(model.groups));
  let idx = 0;
  while (used.has(`g${idx}`)) idx += 1;
  return `g${idx}`;
}

function buildTab(id: string, input: OpenTabInput): WorkspaceTab {
  const isPinnedHome = Boolean(input.isPinnedHome);
  const tab: WorkspaceTab = {
    id,
    kind: input.kind,
    title: defaultTitleForTab(input),
    isPinned: isPinnedHome ? true : Boolean(input.isPinned),
    color: input.color !== undefined && ALLOWED_COLORS.has(input.color) ? input.color : null,
    status: input.status && ALLOWED_STATUSES.has(input.status) ? input.status : "idle",
  };
  if (input.customTitle !== undefined && input.customTitle.trim()) {
    tab.customTitle = input.customTitle.trim();
  }
  if (isPinnedHome) tab.isPinnedHome = true;
  if (input.dormant !== undefined) tab.dormant = input.dormant;
  if (input.conversationId !== undefined) tab.conversationId = input.conversationId;
  if (input.sideChatId !== undefined) tab.sideChatId = input.sideChatId;
  if (input.botId !== undefined) tab.botId = input.botId;
  const providerId = sanitizeProviderId(input.providerId);
  if (providerId) tab.providerId = providerId;
  const botAvatarUrl = sanitizeBotAvatarUrl(input.botAvatarUrl);
  if (botAvatarUrl) tab.botAvatarUrl = botAvatarUrl;
  if (input.shellId !== undefined) tab.shellId = input.shellId;
  if (input.agentCliId !== undefined) tab.agentCliId = input.agentCliId;
  if (input.url !== undefined) tab.url = input.url;
  if (input.filePath !== undefined) tab.filePath = input.filePath;
  if (input.isPreview && input.kind === "file-preview" && !tab.isPinned) tab.isPreview = true;
  return tab;
}

/** PinnedHome selalu menempati posisi terawal grup dan selalu berstatus pinned. */
export function normalizeGroupTabsOrder(tabs: readonly WorkspaceTab[]): WorkspaceTab[] {
  const home: WorkspaceTab[] = [];
  const regular: WorkspaceTab[] = [];
  for (const tab of tabs) {
    if (tab.isPinnedHome) {
      home.push(tab.isPinned ? tab : { ...tab, isPinned: true });
    } else {
      regular.push(tab);
    }
  }
  return [...home, ...regular];
}

function syncGroupRecentIds(tabs: readonly WorkspaceTab[], recentTabIds: readonly string[]): string[] {
  const validIds = new Set(tabs.map((t) => t.id));
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const id of recentTabIds) {
    if (validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      deduped.push(id);
    }
  }
  return deduped;
}

function resolveFallbackActiveTab(tabs: readonly WorkspaceTab[], recentTabIds: readonly string[]): string | null {
  for (let i = recentTabIds.length - 1; i >= 0; i -= 1) {
    const id = recentTabIds[i]!;
    if (tabs.some((t) => t.id === id)) return id;
  }
  return tabs[0]?.id ?? null;
}

export function collectLeafGroupIds(node: TabGroupLayoutNode): string[] {
  if (node.type === "leaf") return [node.groupId];
  return node.children.flatMap(collectLeafGroupIds);
}

export function countVisiblePanes(model: WorkspaceLayoutModel): number {
  return collectLeafGroupIds(model.root).length;
}

export function findGroupIdForTab(model: WorkspaceLayoutModel, tabId: string): string | null {
  for (const groupId of collectLeafGroupIds(model.root)) {
    if (model.groups[groupId]?.tabs.some((t) => t.id === tabId)) return groupId;
  }
  for (const [groupId, group] of Object.entries(model.groups)) {
    if (group.tabs.some((t) => t.id === tabId)) return groupId;
  }
  return null;
}

export function getActiveTab(model: WorkspaceLayoutModel, groupId?: string): WorkspaceTab | null {
  const targetId = groupId ?? model.activeGroupId;
  const group = model.groups[targetId];
  if (!group || group.tabs.length === 0) return null;
  if (group.activeTabId) {
    const found = group.tabs.find((t) => t.id === group.activeTabId);
    if (found) return found;
  }
  return group.tabs[0] ?? null;
}

export function minSplitRatioForDirection(direction: SplitDirection): number {
  return direction === "horizontal" ? MIN_SPLIT_RATIO_HORIZONTAL : MIN_SPLIT_RATIO_VERTICAL;
}

/** Clamp setiap rasio ke minimum arah split dan normalisasi jumlah = 1 dengan algoritma water-filling. */
export function normalizeSplitRatios(rawRatios: readonly number[], direction: SplitDirection): number[] {
  const count = rawRatios.length;
  if (count === 0) return [];
  if (count === 1) return [1];

  const minRatio = Math.min(minSplitRatioForDirection(direction), 1 / count);
  const sanitized = rawRatios.map((r) => (typeof r === "number" && Number.isFinite(r) && r > 0 ? r : minRatio));
  const initialSum = sanitized.reduce((acc, v) => acc + v, 0);
  const normalized = initialSum > 0 ? sanitized.map((v) => v / initialSum) : sanitized.map(() => 1 / count);

  const fixed = new Array<boolean>(count).fill(false);
  const result = [...normalized];

  while (true) {
    let fixedCount = 0;
    let newlyFixed = false;
    for (let i = 0; i < count; i += 1) {
      if (fixed[i]) {
        fixedCount += 1;
      } else if (result[i]! < minRatio - 1e-12) {
        fixed[i] = true;
        result[i] = minRatio;
        fixedCount += 1;
        newlyFixed = true;
      }
    }

    const remainingBudget = 1 - fixedCount * minRatio;
    const unfixedSum = result.reduce((acc, v, idx) => (fixed[idx] ? acc : acc + v), 0);

    if (fixedCount < count) {
      for (let i = 0; i < count; i += 1) {
        if (!fixed[i]) {
          result[i] = unfixedSum > 0 ? (result[i]! / unfixedSum) * remainingBudget : remainingBudget / (count - fixedCount);
        }
      }
    }

    if (!newlyFixed) break;
  }

  // Koreksi residu floating-point pada elemen terbesar yang belum ter-pin (atau elemen terakhir) agar jumlah tepat 1.
  const sum = result.reduce((acc, v) => acc + v, 0);
  const drift = 1 - sum;
  if (Math.abs(drift) > 0) {
    let adjustIdx = count - 1;
    let bestVal = -1;
    for (let i = 0; i < count; i += 1) {
      if (!fixed[i] && result[i]! > bestVal) {
        bestVal = result[i]!;
        adjustIdx = i;
      }
    }
    result[adjustIdx] = Math.max(minRatio, result[adjustIdx]! + drift);
  }

  return result;
}

export function createDefaultWorkspaceLayout(options?: { initialTab?: OpenTabInput }): WorkspaceLayoutModel {
  const initialInput: OpenTabInput = options?.initialTab ?? {
    kind: "chat",
    title: "New chat",
  };
  const tab = buildTab(initialInput.id?.trim() || "tab-1", initialInput);
  const group: TabGroup = {
    id: DEFAULT_GROUP_ID,
    tabs: [tab],
    activeTabId: tab.id,
    recentTabIds: [tab.id],
  };
  return {
    version: 1,
    root: { type: "leaf", groupId: DEFAULT_GROUP_ID },
    groups: { [DEFAULT_GROUP_ID]: group },
    activeGroupId: DEFAULT_GROUP_ID,
    preset: "1",
    filledGroupId: null,
  };
}

/** Jalur Windows tidak membedakan huruf besar atau arah garis miring. */
function comparablePath(filePath = ""): string {
  return /^[a-z]:/i.test(filePath) ? filePath.replace(/\//g, "\\").toLowerCase() : filePath;
}

function isSameTabTarget(existing: WorkspaceTab, input: OpenTabInput): boolean {
  if (input.id && existing.id === input.id) return true;
  if (existing.kind !== input.kind) return false;

  switch (input.kind) {
    case "chat":
      return Boolean(input.conversationId) && existing.conversationId === input.conversationId;
    case "bot-chat":
      if (input.conversationId) {
        return existing.botId === input.botId && existing.conversationId === input.conversationId;
      }
      if (input.isPinnedHome && input.botId) {
        return existing.botId === input.botId && Boolean(existing.isPinnedHome);
      }
      return false;
    case "side-chat":
      return Boolean(input.sideChatId) && existing.sideChatId === input.sideChatId;
    case "file-preview":
      // Folder (jalur relatif) dan tampilan Changes milik satu percakapan.
      if (input.conversationId && existing.conversationId && input.conversationId !== existing.conversationId) return false;
      return Boolean(input.filePath) && comparablePath(existing.filePath) === comparablePath(input.filePath);
    case "bot-settings":
      return Boolean(input.botId) && existing.botId === input.botId;
    case "browser":
      return Boolean(input.url) && input.url !== "works://new-tab" && existing.url === input.url;
    case "terminal":
      return false;
  }
}

function findMatchingTab(
  model: WorkspaceLayoutModel,
  input: OpenTabInput,
  dedupeByTarget: boolean,
): { groupId: string; tab: WorkspaceTab; isVisible: boolean } | null {
  const visible = collectLeafGroupIds(model.root);
  const visibleSet = new Set(visible);
  const searchOrder = [...visible, ...Object.keys(model.groups).filter((id) => !visibleSet.has(id))];

  for (const groupId of searchOrder) {
    const group = model.groups[groupId];
    if (!group) continue;
    for (const tab of group.tabs) {
      if (input.id && tab.id === input.id) {
        return { groupId, tab, isVisible: visibleSet.has(groupId) };
      }
      if (dedupeByTarget && isSameTabTarget(tab, input)) {
        return { groupId, tab, isVisible: visibleSet.has(groupId) };
      }
    }
  }
  return null;
}

function resolveTargetGroupForOpen(
  model: WorkspaceLayoutModel,
  options: OpenTabOptions,
): { nextModel: WorkspaceLayoutModel; targetGroupId: string } {
  const visible = collectLeafGroupIds(model.root);

  if (options.openParallel) {
    let working = model;
    if (visible.length === 1) {
      working = applyPreset(working, "2x1");
    } else if (working.filledGroupId !== null) {
      working = { ...working, filledGroupId: null };
    }
    const nextVisible = collectLeafGroupIds(working.root);
    const secondGroupId = nextVisible[1] ?? nextVisible[0] ?? working.activeGroupId;
    return { nextModel: working, targetGroupId: secondGroupId };
  }

  if (options.groupId && model.groups[options.groupId]) {
    return { nextModel: model, targetGroupId: options.groupId };
  }

  if (model.groups[model.activeGroupId]) {
    return { nextModel: model, targetGroupId: model.activeGroupId };
  }

  const fallback = visible[0] ?? Object.keys(model.groups)[0] ?? DEFAULT_GROUP_ID;
  return { nextModel: model, targetGroupId: fallback };
}

function insertTabIntoGroup(group: TabGroup, tab: WorkspaceTab, activate: boolean, index?: number): TabGroup {
  const baseTabs = group.tabs.filter((t) => t.id !== tab.id);
  let rawTabs: WorkspaceTab[];
  if (tab.isPinnedHome) {
    const lastHomeIdx = baseTabs.reduce((last, item, idx) => (item.isPinnedHome ? idx : last), -1);
    const insertAt = index !== undefined ? Math.min(Math.max(0, index), lastHomeIdx + 1) : lastHomeIdx + 1;
    rawTabs = [...baseTabs.slice(0, insertAt), tab, ...baseTabs.slice(insertAt)];
  } else {
    const homeCount = baseTabs.filter((t) => t.isPinnedHome).length;
    const clampedIndex = index === undefined ? baseTabs.length : Math.min(Math.max(homeCount, index), baseTabs.length);
    rawTabs = [...baseTabs.slice(0, clampedIndex), tab, ...baseTabs.slice(clampedIndex)];
  }
  const tabs = normalizeGroupTabsOrder(rawTabs);
  const recentTabIds = activate
    ? [...syncGroupRecentIds(tabs, group.recentTabIds).filter((id) => id !== tab.id), tab.id]
    : syncGroupRecentIds(tabs, group.recentTabIds);
  const activeTabId = activate ? tab.id : group.activeTabId ?? tab.id;
  return { ...group, tabs, activeTabId, recentTabIds };
}

/**
 * Membuka tab baru di grup aktif atau pane paralel (O-4).
 * Bila `options.dedupe` aktif atau `input.id` bentrok, memfokuskan tab yang sudah ada.
 */
export function openTab(
  model: WorkspaceLayoutModel,
  input: OpenTabInput,
  options: OpenTabOptions = {},
): WorkspaceLayoutModel {
  const activate = options.activate ?? true;
  const dedupeByTarget = Boolean(options.dedupe);
  const match = findMatchingTab(model, input, dedupeByTarget);

  if (match) {
    // Membuka tetap berkas yang sedang di tab sementara menahannya.
    const held = input.isPreview ? model : keepTab(model, match.groupId, match.tab.id);
    const baseModel = options.openParallel && held.filledGroupId !== null ? { ...held, filledGroupId: null } : held;

    if (options.openParallel) {
      const visible = collectLeafGroupIds(baseModel.root);
      const sourceGroup = baseModel.groups[match.groupId];
      if (!match.isVisible || (visible.length === 1 && sourceGroup && sourceGroup.tabs.length > 1)) {
        const { nextModel, targetGroupId } = resolveTargetGroupForOpen(baseModel, options);
        if (match.groupId !== targetGroupId) {
          return moveTabToGroup(nextModel, match.groupId, match.tab.id, targetGroupId);
        }
      }
      if (visible.length > 1 && match.groupId !== visible[1] && sourceGroup && sourceGroup.tabs.length > 1) {
        return moveTabToGroup(baseModel, match.groupId, match.tab.id, visible[1]!);
      }
    } else if (!match.isVisible) {
      const { nextModel, targetGroupId } = resolveTargetGroupForOpen(baseModel, options);
      return moveTabToGroup(nextModel, match.groupId, match.tab.id, targetGroupId);
    }

    return activate ? activateTab(baseModel, match.groupId, match.tab.id) : baseModel;
  }

  const { nextModel, targetGroupId } = resolveTargetGroupForOpen(model, options);
  const targetGroup = nextModel.groups[targetGroupId];
  if (!targetGroup) return nextModel;

  const id = input.id?.trim() || nextTabId(nextModel, options.teamId);
  const newTab = buildTab(id, input);
  // Satu tab sementara per grup: yang baru menempati tempat yang lama.
  const slot = newTab.isPreview ? targetGroup.tabs.findIndex((t) => t.isPreview) : -1;
  const updatedGroup =
    slot < 0
      ? insertTabIntoGroup(targetGroup, newTab, activate)
      : insertTabIntoGroup({ ...targetGroup, tabs: targetGroup.tabs.filter((t) => !t.isPreview) }, newTab, activate, slot);
  if (!activate && slot >= 0 && !updatedGroup.tabs.some((t) => t.id === updatedGroup.activeTabId)) updatedGroup.activeTabId = newTab.id;

  return {
    ...nextModel,
    groups: { ...nextModel.groups, [targetGroupId]: updatedGroup },
    activeGroupId: activate ? targetGroupId : nextModel.activeGroupId,
  };
}

/** Membuka tab atau memfokuskan tab eksisting bila target yang sama sudah terbuka (O-4). */
export function openOrFocusTab(
  model: WorkspaceLayoutModel,
  input: OpenTabInput,
  options: Omit<OpenTabOptions, "dedupe"> = {},
): WorkspaceLayoutModel {
  return openTab(model, input, { ...options, dedupe: true });
}

export function activateGroup(model: WorkspaceLayoutModel, groupId: string): WorkspaceLayoutModel {
  const group = model.groups[groupId];
  if (!group) return model;
  if (model.activeGroupId === groupId && group.activeTabId) return model;

  const targetTabId = group.activeTabId && group.tabs.some((t) => t.id === group.activeTabId)
    ? group.activeTabId
    : resolveFallbackActiveTab(group.tabs, group.recentTabIds);

  if (!targetTabId) {
    return { ...model, activeGroupId: groupId };
  }
  return activateTab(model, groupId, targetTabId);
}

export function activateTab(model: WorkspaceLayoutModel, groupId: string, tabId: string): WorkspaceLayoutModel {
  const group = model.groups[groupId];
  if (!group) return model;
  const target = group.tabs.find((t) => t.id === tabId);
  if (!target) return model;

  const tabs = target.status === "unread"
    ? group.tabs.map((t) => (t.id === tabId ? { ...t, status: "idle" as const } : t))
    : group.tabs;
  const recentTabIds = [...syncGroupRecentIds(tabs, group.recentTabIds).filter((id) => id !== tabId), tabId];

  return {
    ...model,
    activeGroupId: groupId,
    groups: {
      ...model.groups,
      [groupId]: {
        ...group,
        tabs,
        activeTabId: tabId,
        recentTabIds,
      },
    },
  };
}

export function closeTab(
  model: WorkspaceLayoutModel,
  groupId: string,
  tabId: string,
  options: CloseTabOptions = {},
): WorkspaceLayoutModel {
  const group = model.groups[groupId];
  if (!group) return model;
  const target = group.tabs.find((t) => t.id === tabId);
  if (!target) return model;

  if (target.isPinnedHome) return model;
  if (target.isPinned && !options.force) return model;

  const tabs = group.tabs.filter((t) => t.id !== tabId);
  const recentTabIds = syncGroupRecentIds(tabs, group.recentTabIds.filter((id) => id !== tabId));
  const activeTabId = group.activeTabId === tabId
    ? resolveFallbackActiveTab(tabs, recentTabIds)
    : group.activeTabId;

  return {
    ...model,
    groups: {
      ...model.groups,
      [groupId]: {
        ...group,
        tabs,
        activeTabId,
        recentTabIds,
      },
    },
  };
}

export function closeOtherTabs(
  model: WorkspaceLayoutModel,
  groupId: string,
  keepTabId: string,
): WorkspaceLayoutModel {
  const group = model.groups[groupId];
  if (!group) return model;
  const keepTab = group.tabs.find((t) => t.id === keepTabId);
  if (!keepTab) return model;

  const tabs = group.tabs.filter((t) => t.id === keepTabId || t.isPinnedHome || t.isPinned);
  const recentTabIds = [
    ...syncGroupRecentIds(tabs, group.recentTabIds).filter((id) => id !== keepTabId),
    keepTabId,
  ];

  return {
    ...model,
    activeGroupId: groupId,
    groups: {
      ...model.groups,
      [groupId]: {
        ...group,
        tabs,
        activeTabId: keepTabId,
        recentTabIds,
      },
    },
  };
}

export function reorderTab(
  model: WorkspaceLayoutModel,
  groupId: string,
  tabId: string,
  targetIndex: number,
): WorkspaceLayoutModel {
  const group = model.groups[groupId];
  if (!group) return model;
  const currentIndex = group.tabs.findIndex((t) => t.id === tabId);
  if (currentIndex === -1) return model;

  const moving = group.tabs[currentIndex]!;
  const without = group.tabs.filter((t) => t.id !== tabId);
  const homeCount = without.filter((t) => t.isPinnedHome).length;

  const boundedIndex = moving.isPinnedHome
    ? Math.min(Math.max(0, targetIndex), homeCount)
    : Math.min(Math.max(homeCount, targetIndex), without.length);

  const reordered = normalizeGroupTabsOrder([
    ...without.slice(0, boundedIndex),
    moving,
    ...without.slice(boundedIndex),
  ]);

  return {
    ...model,
    groups: {
      ...model.groups,
      [groupId]: {
        ...group,
        tabs: reordered,
      },
    },
  };
}

export function moveTabToGroup(
  model: WorkspaceLayoutModel,
  sourceGroupId: string,
  tabId: string,
  targetGroupId: string,
  targetIndex?: number,
): WorkspaceLayoutModel {
  const source = model.groups[sourceGroupId];
  const target = model.groups[targetGroupId];
  if (!source || !target) return model;
  const tab = source.tabs.find((t) => t.id === tabId);
  if (!tab) return model;

  if (sourceGroupId === targetGroupId) {
    return targetIndex !== undefined ? reorderTab(model, sourceGroupId, tabId, targetIndex) : activateTab(model, sourceGroupId, tabId);
  }

  const nextSourceTabs = source.tabs.filter((t) => t.id !== tabId);
  const nextSourceRecent = syncGroupRecentIds(nextSourceTabs, source.recentTabIds.filter((id) => id !== tabId));
  const nextSourceActive = source.activeTabId === tabId
    ? resolveFallbackActiveTab(nextSourceTabs, nextSourceRecent)
    : source.activeTabId;

  const movedTab: WorkspaceTab = tab.status === "unread" ? { ...tab, status: "idle" } : { ...tab };
  if (target.tabs.some((t) => t.isPreview)) delete movedTab.isPreview;
  const nextTarget = insertTabIntoGroup(target, movedTab, true, targetIndex);

  return {
    ...model,
    activeGroupId: targetGroupId,
    groups: {
      ...model.groups,
      [sourceGroupId]: {
        ...source,
        tabs: nextSourceTabs,
        activeTabId: nextSourceActive,
        recentTabIds: nextSourceRecent,
      },
      [targetGroupId]: nextTarget,
    },
  };
}

/**
 * Memutar tab aktif mengikuti urutan MRU (`recentTabIds`) dalam grup aktif atau grup target (`Ctrl+Tab` / `Ctrl+Shift+Tab`).
 * Sengaja tidak mengubah urutan `recentTabIds` agar penekanan berulang menjangkau seluruh tab.
 */
export function cycleTabMru(
  model: WorkspaceLayoutModel,
  direction: "next" | "prev",
  groupId?: string,
): WorkspaceLayoutModel {
  const targetGroupId = groupId ?? model.activeGroupId;
  const group = model.groups[targetGroupId];
  if (!group || group.tabs.length <= 1) return model;

  const existingIds = group.tabs.map((t) => t.id);
  const validRecent = syncGroupRecentIds(group.tabs, group.recentTabIds);
  const mruMostFirst = [
    ...[...validRecent].reverse(),
    ...existingIds.filter((id) => !validRecent.includes(id)),
  ];

  const currentIdx = group.activeTabId ? mruMostFirst.indexOf(group.activeTabId) : 0;
  const safeIdx = currentIdx >= 0 ? currentIdx : 0;
  const step = direction === "next" ? 1 : -1;
  const nextIdx = (safeIdx + step + mruMostFirst.length) % mruMostFirst.length;
  const nextTabId = mruMostFirst[nextIdx]!;

  const tabs = group.tabs.map((t) =>
    t.id === nextTabId && t.status === "unread" ? { ...t, status: "idle" as const } : t,
  );

  return {
    ...model,
    activeGroupId: targetGroupId,
    groups: {
      ...model.groups,
      [targetGroupId]: {
        ...group,
        tabs,
        activeTabId: nextTabId,
      },
    },
  };
}

function updateTabInGroup(
  model: WorkspaceLayoutModel,
  groupId: string,
  tabId: string,
  updater: (tab: WorkspaceTab) => WorkspaceTab,
): WorkspaceLayoutModel {
  const group = model.groups[groupId];
  if (!group) return model;
  let changed = false;
  const tabs = group.tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const next = updater(tab);
    if (next !== tab) changed = true;
    return next;
  });
  if (!changed) return model;
  return {
    ...model,
    groups: {
      ...model.groups,
      [groupId]: { ...group, tabs },
    },
  };
}

export function renameTab(
  model: WorkspaceLayoutModel,
  groupId: string,
  tabId: string,
  customTitle: string | undefined,
): WorkspaceLayoutModel {
  const trimmed = customTitle?.trim();
  return updateTabInGroup(model, groupId, tabId, (tab) => {
    if (!trimmed) {
      if (tab.customTitle === undefined) return tab;
      const copy = { ...tab };
      delete copy.customTitle;
      return copy;
    }
    if (tab.customTitle === trimmed) return tab;
    return { ...tab, customTitle: trimmed };
  });
}

export function setTabColor(
  model: WorkspaceLayoutModel,
  groupId: string,
  tabId: string,
  color: WorkspaceTabColor,
): WorkspaceLayoutModel {
  if (!ALLOWED_COLORS.has(color)) return model;
  return updateTabInGroup(model, groupId, tabId, (tab) => (tab.color === color ? tab : { ...tab, color }));
}

export function togglePinTab(model: WorkspaceLayoutModel, groupId: string, tabId: string): WorkspaceLayoutModel {
  return updateTabInGroup(model, groupId, tabId, (tab) => {
    if (tab.isPinnedHome) return tab;
    const next = { ...tab, isPinned: !tab.isPinned };
    delete next.isPreview;
    return next;
  });
}

/** Menahan tab sementara menjadi tab tetap (klik dua kali atau "Keep open"). */
export function keepTab(model: WorkspaceLayoutModel, groupId: string, tabId: string): WorkspaceLayoutModel {
  return updateTabInGroup(model, groupId, tabId, (tab) => {
    if (!tab.isPreview) return tab;
    const next = { ...tab };
    delete next.isPreview;
    return next;
  });
}

export function setTabStatus(
  model: WorkspaceLayoutModel,
  groupId: string,
  tabId: string,
  status: WorkspaceTabStatus,
): WorkspaceLayoutModel {
  if (!ALLOWED_STATUSES.has(status)) return model;
  return updateTabInGroup(model, groupId, tabId, (tab) => (tab.status === status ? tab : { ...tab, status }));
}

export function wakeDormantTab(
  model: WorkspaceLayoutModel,
  groupId: string,
  tabId: string,
  options: WakeDormantOptions = {},
): WorkspaceLayoutModel {
  const updated = updateTabInGroup(model, groupId, tabId, (tab) => {
    const nextStatus = options.status && ALLOWED_STATUSES.has(options.status) ? options.status : tab.status;
    if (!tab.dormant && nextStatus === tab.status) return tab;
    return { ...tab, dormant: false, status: nextStatus };
  });
  return options.activate ? activateTab(updated, groupId, tabId) : updated;
}

export function setTabDormant(
  model: WorkspaceLayoutModel,
  groupId: string,
  tabId: string,
  dormant: boolean,
): WorkspaceLayoutModel {
  return updateTabInGroup(model, groupId, tabId, (tab) =>
    tab.dormant === dormant ? tab : { ...tab, dormant },
  );
}

function insertSplitLeaf(
  node: TabGroupLayoutNode,
  targetGroupId: string,
  newGroupId: string,
  direction: SplitDirection,
  position: "before" | "after",
): { node: TabGroupLayoutNode; inserted: boolean } {
  if (node.type === "leaf") {
    if (node.groupId !== targetGroupId) return { node, inserted: false };
    const newLeaf: TabGroupLayoutNode = { type: "leaf", groupId: newGroupId };
    const children = position === "before" ? [newLeaf, node] : [node, newLeaf];
    return {
      inserted: true,
      node: {
        type: "split",
        direction,
        ratios: [0.5, 0.5],
        children,
      },
    };
  }

  let inserted = false;
  const nextChildren: TabGroupLayoutNode[] = [];
  const nextRatios: number[] = [];

  for (let i = 0; i < node.children.length; i += 1) {
    const child = node.children[i]!;
    const ratio = node.ratios[i] ?? 1 / node.children.length;

    if (!inserted && child.type === "leaf" && child.groupId === targetGroupId && node.direction === direction) {
      inserted = true;
      const newLeaf: TabGroupLayoutNode = { type: "leaf", groupId: newGroupId };
      if (position === "before") {
        nextChildren.push(newLeaf, child);
      } else {
        nextChildren.push(child, newLeaf);
      }
      nextRatios.push(ratio / 2, ratio / 2);
      continue;
    }

    if (!inserted) {
      const res = insertSplitLeaf(child, targetGroupId, newGroupId, direction, position);
      if (res.inserted) {
        inserted = true;
        nextChildren.push(res.node);
        nextRatios.push(ratio);
        continue;
      }
    }

    nextChildren.push(child);
    nextRatios.push(ratio);
  }

  if (!inserted) return { node, inserted: false };
  return {
    inserted: true,
    node: {
      type: "split",
      direction: node.direction,
      ratios: normalizeSplitRatios(nextRatios, node.direction),
      children: nextChildren,
    },
  };
}

/** Membagi pane target mengikuti batas keras maksimal 4 pane (O-4). */
export function splitGroup(
  model: WorkspaceLayoutModel,
  groupId: string,
  direction: SplitDirection,
  options: SplitGroupOptions = {},
): WorkspaceLayoutModel {
  if (countVisiblePanes(model) >= MAX_WORKSPACE_PANES) return model;
  const visible = collectLeafGroupIds(model.root);
  if (!visible.includes(groupId)) return model;

  const candidateId = options.newGroupId?.trim();
  const newGroupId = candidateId && !model.groups[candidateId] ? candidateId : nextGroupId(model);
  const position = options.position ?? "after";
  const splitRes = insertSplitLeaf(model.root, groupId, newGroupId, direction, position);
  if (!splitRes.inserted) return model;

  let newGroup: TabGroup = {
    id: newGroupId,
    tabs: [],
    activeTabId: null,
    recentTabIds: [],
  };

  if (options.initialTab) {
    const tabId = options.initialTab.id?.trim() || nextTabId(model);
    const tab = buildTab(tabId, options.initialTab);
    newGroup = {
      id: newGroupId,
      tabs: [tab],
      activeTabId: tab.id,
      recentTabIds: [tab.id],
    };
  }

  return {
    ...model,
    root: splitRes.node,
    groups: { ...model.groups, [newGroupId]: newGroup },
    activeGroupId: options.activateNewGroup ? newGroupId : model.activeGroupId,
    preset: "custom",
    filledGroupId: null,
  };
}

/** Menyeret tab ke tepi pane (`left`/`right`/`top`/`bottom`) untuk split baru selama pane < 4 (O-4). */
export function dragTabToSplit(
  model: WorkspaceLayoutModel,
  sourceGroupId: string,
  tabId: string,
  targetGroupId: string,
  edge: SplitEdge,
): WorkspaceLayoutModel {
  if (countVisiblePanes(model) >= MAX_WORKSPACE_PANES) return model;
  const sourceGroup = model.groups[sourceGroupId];
  const targetGroup = model.groups[targetGroupId];
  if (!sourceGroup || !targetGroup) return model;
  if (!sourceGroup.tabs.some((t) => t.id === tabId)) return model;
  if (!collectLeafGroupIds(model.root).includes(targetGroupId)) return model;
  if (sourceGroupId === targetGroupId && sourceGroup.tabs.length <= 1) return model;

  const direction: SplitDirection = edge === "left" || edge === "right" ? "horizontal" : "vertical";
  const position: "before" | "after" = edge === "left" || edge === "top" ? "before" : "after";

  const newGroupId = nextGroupId(model);
  const splitted = splitGroup(model, targetGroupId, direction, { position, newGroupId });
  if (splitted === model) return model;

  return moveTabToGroup(splitted, sourceGroupId, tabId, newGroupId);
}

/** Memindahkan tab ke split pane baru pada sisi `edge`, termasuk saat grup asal hanya berisi 1 tab (tolak PinnedHome & >4 pane). */
export function moveTabToNewSplit(
  model: WorkspaceLayoutModel,
  sourceGroupId: string,
  tabId: string,
  edge: SplitEdge,
): WorkspaceLayoutModel {
  if (countVisiblePanes(model) >= MAX_WORKSPACE_PANES) return model;
  const sourceGroup = model.groups[sourceGroupId];
  if (!sourceGroup) return model;
  const targetTab = sourceGroup.tabs.find((t) => t.id === tabId);
  if (!targetTab || targetTab.isPinnedHome) return model;
  if (!collectLeafGroupIds(model.root).includes(sourceGroupId)) return model;

  const direction: SplitDirection = edge === "left" || edge === "right" ? "horizontal" : "vertical";
  const position: "before" | "after" = edge === "left" || edge === "top" ? "before" : "after";

  const newGroupId = nextGroupId(model);
  const splitted = splitGroup(model, sourceGroupId, direction, { position, newGroupId });
  if (splitted === model) return model;

  return moveTabToGroup(splitted, sourceGroupId, tabId, newGroupId);
}

function updateSplitNodeAtPath(
  node: TabGroupLayoutNode,
  path: readonly number[],
  updater: (splitNode: Extract<TabGroupLayoutNode, { type: "split" }>) => TabGroupLayoutNode,
): TabGroupLayoutNode {
  if (path.length === 0) {
    return node.type === "split" ? updater(node) : node;
  }
  if (node.type !== "split") return node;
  const [head, ...rest] = path;
  if (head === undefined || head < 0 || head >= node.children.length) return node;
  const updatedChild = updateSplitNodeAtPath(node.children[head]!, rest, updater);
  if (updatedChild === node.children[head]) return node;
  const children = node.children.map((child, idx) => (idx === head ? updatedChild : child));
  return { ...node, children };
}

/** Mengubah rasio pada node split di `path`, di-clamp (`0.14` horizontal / `0.18` vertikal) dan dinormalisasi = 1. */
export function resizeSplit(
  model: WorkspaceLayoutModel,
  path: readonly number[],
  ratios: readonly number[],
): WorkspaceLayoutModel {
  const nextRoot = updateSplitNodeAtPath(model.root, path, (splitNode) => {
    if (ratios.length !== splitNode.children.length) return splitNode;
    return {
      ...splitNode,
      ratios: normalizeSplitRatios(ratios, splitNode.direction),
    };
  });
  if (nextRoot === model.root) return model;
  return { ...model, root: nextRoot };
}

/** Menggeser pembatas antara `children[dividerIndex]` dan `children[dividerIndex + 1]` sebesar `delta`. */
export function resizeSplitDivider(
  model: WorkspaceLayoutModel,
  path: readonly number[],
  dividerIndex: number,
  delta: number,
): WorkspaceLayoutModel {
  if (!Number.isFinite(delta) || delta === 0) return model;
  const nextRoot = updateSplitNodeAtPath(model.root, path, (splitNode) => {
    if (dividerIndex < 0 || dividerIndex >= splitNode.children.length - 1) return splitNode;
    const minRatio = Math.min(minSplitRatioForDirection(splitNode.direction), 1 / splitNode.children.length);
    const currentA = splitNode.ratios[dividerIndex]!;
    const currentB = splitNode.ratios[dividerIndex + 1]!;
    const pairTotal = currentA + currentB;
    const clampedA = Math.min(Math.max(minRatio, currentA + delta), Math.max(minRatio, pairTotal - minRatio));
    const clampedB = pairTotal - clampedA;
    const nextRatios = splitNode.ratios.map((r, idx) => {
      if (idx === dividerIndex) return clampedA;
      if (idx === dividerIndex + 1) return clampedB;
      return r;
    });
    return {
      ...splitNode,
      ratios: normalizeSplitRatios(nextRatios, splitNode.direction),
    };
  });
  if (nextRoot === model.root) return model;
  return { ...model, root: nextRoot };
}

function swapLeafIds(node: TabGroupLayoutNode, groupIdA: string, groupIdB: string): TabGroupLayoutNode {
  if (node.type === "leaf") {
    if (node.groupId === groupIdA) return { type: "leaf", groupId: groupIdB };
    if (node.groupId === groupIdB) return { type: "leaf", groupId: groupIdA };
    return node;
  }
  const children = node.children.map((child) => swapLeafIds(child, groupIdA, groupIdB));
  return { ...node, children };
}

export function swapGroups(model: WorkspaceLayoutModel, groupIdA: string, groupIdB: string): WorkspaceLayoutModel {
  if (groupIdA === groupIdB) return model;
  const visible = collectLeafGroupIds(model.root);
  if (!visible.includes(groupIdA) || !visible.includes(groupIdB)) return model;
  return {
    ...model,
    root: swapLeafIds(model.root, groupIdA, groupIdB),
  };
}

export function toggleFillGroup(model: WorkspaceLayoutModel, groupId: string): WorkspaceLayoutModel {
  const visible = collectLeafGroupIds(model.root);
  if (visible.length <= 1 || !visible.includes(groupId)) {
    return model.filledGroupId === null ? model : { ...model, filledGroupId: null };
  }
  if (model.filledGroupId === groupId) {
    return { ...model, filledGroupId: null };
  }
  return {
    ...model,
    filledGroupId: groupId,
    activeGroupId: groupId,
  };
}

function removeLeaf(node: TabGroupLayoutNode, groupId: string): TabGroupLayoutNode | null {
  if (node.type === "leaf") return node.groupId === groupId ? null : node;
  const children: TabGroupLayoutNode[] = [];
  const ratios: number[] = [];
  node.children.forEach((child, idx) => {
    const next = removeLeaf(child, groupId);
    if (!next) return;
    children.push(next);
    ratios.push(node.ratios[idx] ?? 1 / node.children.length);
  });
  if (children.length === 0) return null;
  if (children.length === 1) return children[0]!;
  return { type: "split", direction: node.direction, ratios: normalizeSplitRatios(ratios, node.direction), children };
}

/** Menutup pane: semua tab pindah ke pane pertama (kiri atas) yang tersisa, layout dirapatkan. Pane tunggal tidak bisa ditutup. */
export function closeGroup(model: WorkspaceLayoutModel, groupId: string): WorkspaceLayoutModel {
  const visible = collectLeafGroupIds(model.root);
  if (visible.length <= 1 || !visible.includes(groupId)) return model;
  const root = removeLeaf(model.root, groupId);
  if (!root) return model;
  const destId = collectLeafGroupIds(root)[0]!;
  let next: WorkspaceLayoutModel = model;
  for (const tab of model.groups[groupId]?.tabs ?? []) {
    next = moveTabToGroup(next, groupId, tab.id, destId);
  }
  const { [groupId]: _closed, ...groups } = next.groups;
  return { ...next, root, groups, activeGroupId: destId, preset: "custom", filledGroupId: null };
}

function presetPaneCount(preset: WorkspaceBuiltInPreset): number {
  switch (preset) {
    case "1":
      return 1;
    case "2x1":
    case "1x2":
      return 2;
    case "1+3":
    case "2x2":
    case "4x1":
      return 4;
  }
}

function buildPresetTree(preset: WorkspaceBuiltInPreset, groupIds: readonly string[]): TabGroupLayoutNode {
  const [g0, g1, g2, g3] = groupIds;
  switch (preset) {
    case "1":
      return { type: "leaf", groupId: g0! };
    case "2x1":
      return {
        type: "split",
        direction: "horizontal",
        ratios: [0.5, 0.5],
        children: [
          { type: "leaf", groupId: g0! },
          { type: "leaf", groupId: g1! },
        ],
      };
    case "1x2":
      return {
        type: "split",
        direction: "vertical",
        ratios: [0.5, 0.5],
        children: [
          { type: "leaf", groupId: g0! },
          { type: "leaf", groupId: g1! },
        ],
      };
    case "1+3":
      return {
        type: "split",
        direction: "horizontal",
        ratios: [0.5, 0.5],
        children: [
          { type: "leaf", groupId: g0! },
          {
            type: "split",
            direction: "vertical",
            ratios: normalizeSplitRatios([1, 1, 1], "vertical"),
            children: [
              { type: "leaf", groupId: g1! },
              { type: "leaf", groupId: g2! },
              { type: "leaf", groupId: g3! },
            ],
          },
        ],
      };
    case "2x2":
      return {
        type: "split",
        direction: "vertical",
        ratios: [0.5, 0.5],
        children: [
          {
            type: "split",
            direction: "horizontal",
            ratios: [0.5, 0.5],
            children: [
              { type: "leaf", groupId: g0! },
              { type: "leaf", groupId: g1! },
            ],
          },
          {
            type: "split",
            direction: "horizontal",
            ratios: [0.5, 0.5],
            children: [
              { type: "leaf", groupId: g2! },
              { type: "leaf", groupId: g3! },
            ],
          },
        ],
      };
    case "4x1":
      return {
        type: "split",
        direction: "horizontal",
        ratios: [0.25, 0.25, 0.25, 0.25],
        children: [
          { type: "leaf", groupId: g0! },
          { type: "leaf", groupId: g1! },
          { type: "leaf", groupId: g2! },
          { type: "leaf", groupId: g3! },
        ],
      };
  }
}

/**
 * Menerapkan preset kolase 1–4 pane (`1`, `2x1`, `1x2`, `1+3`, `2x2`, `4x1`).
 * Saat preset mengecil, tab di grup tersembunyi tetap dipertahankan di `model.groups` untuk pemulihan nanti.
 */
export function applyPreset(model: WorkspaceLayoutModel, preset: WorkspaceBuiltInPreset): WorkspaceLayoutModel {
  const needed = presetPaneCount(preset);
  const currentVisible = collectLeafGroupIds(model.root);
  const visibleSet = new Set(currentVisible);
  const hiddenIds = Object.keys(model.groups).filter((id) => !visibleSet.has(id));
  const orderedExisting = [...currentVisible, ...hiddenIds];

  const nextGroups: Record<string, TabGroup> = { ...model.groups };
  const slotGroupIds: string[] = [];

  for (let i = 0; i < needed; i += 1) {
    const existingId = orderedExisting[i];
    if (existingId && nextGroups[existingId]) {
      slotGroupIds.push(existingId);
    } else {
      let idx = 0;
      while (nextGroups[`g${idx}`]) idx += 1;
      const freshId = `g${idx}`;
      nextGroups[freshId] = {
        id: freshId,
        tabs: [],
        activeTabId: null,
        recentTabIds: [],
      };
      slotGroupIds.push(freshId);
    }
  }

  const nextRoot = buildPresetTree(preset, slotGroupIds);
  const nextActiveGroupId = slotGroupIds.includes(model.activeGroupId) ? model.activeGroupId : slotGroupIds[0]!;
  const nextFilledGroupId = needed > 1 && model.filledGroupId && slotGroupIds.includes(model.filledGroupId)
    ? model.filledGroupId
    : null;

  return {
    ...model,
    root: nextRoot,
    groups: nextGroups,
    activeGroupId: nextActiveGroupId,
    preset,
    filledGroupId: nextFilledGroupId,
  };
}

function resetNodeProportions(node: TabGroupLayoutNode): TabGroupLayoutNode {
  if (node.type === "leaf") return node;
  const children = node.children.map(resetNodeProportions);
  const equal = normalizeSplitRatios(
    children.map(() => 1),
    node.direction,
  );
  return {
    ...node,
    ratios: equal,
    children,
  };
}

/** Mengembalikan seluruh rasio split dalam pohon ke proporsi sama rata. */
export function resetProportions(model: WorkspaceLayoutModel): WorkspaceLayoutModel {
  const root = resetNodeProportions(model.root);
  if (root === model.root) return model;
  return { ...model, root };
}
