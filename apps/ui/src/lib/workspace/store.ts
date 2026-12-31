import { useSyncExternalStore } from "react";
import {
  activateGroup,
  activateTab,
  applyPreset,
  closeOtherTabs,
  closeTab,
  createDefaultWorkspaceLayout,
  cycleTabMru,
  dragTabToSplit,
  findGroupIdForTab,
  getActiveTab,
  moveTabToGroup,
  moveTabToNewSplit,
  openOrFocusTab,
  openTab,
  renameTab,
  reorderTab,
  resetProportions,
  resizeSplit,
  resizeSplitDivider,
  sanitizeBotAvatarUrl,
  sanitizeProviderId,
  setTabColor,
  setTabDormant,
  setTabStatus,
  splitGroup,
  swapGroups,
  toggleFillGroup,
  closeGroup,
  keepTab,
  togglePinTab,
  wakeDormantTab,
} from "./model";
import {
  DEFAULT_TEAM_ID,
  WORKSPACE_LAYOUT_STORAGE_KEY,
  botLayoutKey,
  isBotLayoutKey,
  loadActiveTeamId,
  loadWorkspaceLayout,
  normalizeTeamId,
  pruneMissingTargets,
  sanitizeBrowserUrl,
  saveActiveTeamId,
  saveWorkspaceLayout,
  workspaceLayoutStorageKey,
} from "./persistence";
import type {
  CloseTabOptions,
  ExistingWorkspaceTargets,
  OpenTabInput,
  OpenTabOptions,
  SplitDirection,
  SplitEdge,
  SplitGroupOptions,
  WakeDormantOptions,
  WorkspaceBuiltInPreset,
  WorkspaceLayoutModel,
  WorkspaceTab,
  WorkspaceTabColor,
  WorkspaceTabStatus,
} from "./types";

const listeners = new Set<() => void>();
const SERVER_SNAPSHOT: WorkspaceLayoutModel = createDefaultWorkspaceLayout();

let initialized = false;
let activeTeamId: string = DEFAULT_TEAM_ID;
const layoutsByTeam = new Map<string, WorkspaceLayoutModel>();
const savedTeams = new Set<string>();
/** Daftar percakapan lengkap dari pembersihan terakhir, untuk susunan Bot yang baru dimuat sesudahnya. */
let knownConversationIds: ExistingWorkspaceTargets["conversationIds"];

function detectSavedLayout(teamId: string): boolean {
  try {
    if (typeof globalThis === "undefined" || !("localStorage" in globalThis) || globalThis.localStorage === null) {
      return false;
    }
    if (globalThis.localStorage.getItem(workspaceLayoutStorageKey(teamId))) return true;
    return teamId === DEFAULT_TEAM_ID && Boolean(globalThis.localStorage.getItem(WORKSPACE_LAYOUT_STORAGE_KEY));
  } catch {
    return false;
  }
}

function ensureTeamLoaded(teamId: string): WorkspaceLayoutModel {
  const id = normalizeTeamId(teamId);
  const existing = layoutsByTeam.get(id);
  if (existing) return existing;
  if (detectSavedLayout(id)) savedTeams.add(id);
  else savedTeams.delete(id);
  let loaded = loadWorkspaceLayout(undefined, id);
  if (isBotLayoutKey(id)) loaded = pruneMissingTargets(loaded, { conversationIds: knownConversationIds });
  layoutsByTeam.set(id, loaded);
  return loaded;
}

function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;
  activeTeamId = loadActiveTeamId();
  ensureTeamLoaded(activeTeamId);
}

function notifyListeners(): void {
  for (const listener of listeners) listener();
}

function commitModel(next: WorkspaceLayoutModel, persist = true, teamId = activeTeamId): WorkspaceLayoutModel {
  ensureInitialized();
  const id = normalizeTeamId(teamId);
  const prev = ensureTeamLoaded(id);
  if (next === prev) return prev;
  layoutsByTeam.set(id, next);
  if (persist) saveWorkspaceLayout(next, undefined, id);
  notifyListeners();
  return next;
}

export function getActiveTeamId(): string {
  ensureInitialized();
  return activeTeamId;
}

export function useActiveTeamId(): string {
  return useSyncExternalStore(subscribeWorkspaceLayout, getActiveTeamId, () => DEFAULT_TEAM_ID);
}

export function getTeamLayout(teamId: string): WorkspaceLayoutModel {
  ensureInitialized();
  return ensureTeamLoaded(teamId);
}

export function switchTeam(teamId: string): WorkspaceLayoutModel {
  ensureInitialized();
  const nextTeamId = normalizeTeamId(teamId);
  const nextModel = ensureTeamLoaded(nextTeamId);
  if (nextTeamId === activeTeamId) return nextModel;
  activeTeamId = nextTeamId;
  // Kunci Bot tidak ditulis: versi 1.13.2 membaca nilai ini sebagai id Team.
  if (!isBotLayoutKey(nextTeamId)) saveActiveTeamId(nextTeamId);
  notifyListeners();
  return nextModel;
}

export function setActiveTeamId(teamId: string): WorkspaceLayoutModel {
  return switchTeam(teamId);
}

/** Mengumpulkan seluruh tab non-dormant per Team (untuk reap() sesi desktop dan sinyal lintas Team). */
export function collectLiveTabsByTeam(): Map<string, WorkspaceTab[]> {
  ensureInitialized();
  const byTeam = new Map<string, WorkspaceTab[]>();
  for (const [teamId, model] of layoutsByTeam.entries()) {
    const tabs: WorkspaceTab[] = [];
    for (const group of Object.values(model.groups)) {
      for (const tab of group.tabs) {
        if (tab.dormant !== true) tabs.push(tab);
      }
    }
    byTeam.set(teamId, tabs);
  }
  return byTeam;
}

/** Mengumpulkan seluruh tab non-dormant dari Team aktif maupun Team latar (untuk reap() sesi desktop). */
export function collectAllLiveTabs(): WorkspaceTab[] {
  ensureInitialized();
  const tabs: WorkspaceTab[] = [];
  for (const list of collectLiveTabsByTeam().values()) {
    tabs.push(...list);
  }
  return tabs;
}

export function getWorkspaceLayout(): WorkspaceLayoutModel {
  ensureInitialized();
  return ensureTeamLoaded(activeTeamId);
}

export function hadSavedWorkspaceLayout(): boolean {
  ensureInitialized();
  return savedTeams.has(activeTeamId);
}

export function subscribeWorkspaceLayout(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useWorkspaceLayout(): WorkspaceLayoutModel {
  return useSyncExternalStore(subscribeWorkspaceLayout, getWorkspaceLayout, () => SERVER_SNAPSHOT);
}

export function reloadWorkspaceLayoutFromStorage(): WorkspaceLayoutModel {
  initialized = true;
  activeTeamId = loadActiveTeamId();
  layoutsByTeam.clear();
  savedTeams.clear();
  knownConversationIds = undefined;
  const loaded = ensureTeamLoaded(activeTeamId);
  notifyListeners();
  return loaded;
}

export function pruneWorkspaceMissingTargets(existing: ExistingWorkspaceTargets): WorkspaceLayoutModel {
  ensureInitialized();
  // Hanya percakapan: id side chat dikumpulkan dari susunan yang tampil saja, jadi tidak berlaku di susunan lain.
  const { conversationIds } = existing;
  if (conversationIds) {
    knownConversationIds = conversationIds;
    for (const [key, model] of [...layoutsByTeam]) {
      if (isBotLayoutKey(key)) commitModel(pruneMissingTargets(model, { conversationIds }), true, key);
    }
  }
  return commitModel(pruneMissingTargets(getWorkspaceLayout(), existing));
}

export function resetWorkspaceStore(model?: WorkspaceLayoutModel): WorkspaceLayoutModel {
  if (model) {
    initialized = true;
    activeTeamId = DEFAULT_TEAM_ID;
    layoutsByTeam.clear();
    savedTeams.clear();
    knownConversationIds = undefined;
    layoutsByTeam.set(activeTeamId, model);
    saveWorkspaceLayout(model, undefined, activeTeamId);
    notifyListeners();
    return model;
  }
  return reloadWorkspaceLayoutFromStorage();
}

export function replaceWorkspaceLayout(model: WorkspaceLayoutModel): WorkspaceLayoutModel {
  return commitModel(model);
}

export function openWorkspaceTab(input: OpenTabInput, options?: OpenTabOptions): WorkspaceLayoutModel {
  const teamId = options?.teamId ?? getActiveTeamId();
  return commitModel(openTab(getTeamLayout(teamId), input, { ...options, teamId }), true, teamId);
}

export function openOrFocusWorkspaceTab(
  input: OpenTabInput,
  options?: Omit<OpenTabOptions, "dedupe">,
): WorkspaceLayoutModel {
  const teamId = options?.teamId ?? getActiveTeamId();
  return commitModel(openOrFocusTab(getTeamLayout(teamId), input, { ...options, teamId }), true, teamId);
}

export function openNewChatWorkspaceTab(
  options?: Omit<OpenTabOptions, "dedupe">,
): { model: WorkspaceLayoutModel; tabId: string | null } {
  // "New chat" selalu Works biasa (35.5b), juga saat Team lain aktif.
  const teamId = options?.teamId ?? DEFAULT_TEAM_ID;
  // groupId milik layout Team lama tidak berlaku setelah pindah ruang kerja.
  const groupId = teamId === getActiveTeamId() ? options?.groupId : undefined;
  switchTeam(teamId);
  const prev = getTeamLayout(teamId);
  const next = openTab(prev, { kind: "chat", title: "New chat" }, { ...options, groupId, teamId });
  const committed = commitModel(next, true, teamId);
  const active = getActiveTab(committed, groupId);
  return { model: committed, tabId: active?.id ?? null };
}

export function activateWorkspaceTab(groupId: string, tabId: string): WorkspaceLayoutModel {
  return commitModel(activateTab(getWorkspaceLayout(), groupId, tabId));
}

/**
 * Menampilkan susunan pemilik tab lalu mengaktifkannya. `fallbackKey` didahulukan (id bawaan `tab-1`
 * ada di banyak susunan) dan tetap ditampilkan bila tab tidak ditemukan.
 */
export function focusTab(tabId: string, fallbackKey: string): boolean {
  ensureInitialized();
  const owns = (model: WorkspaceLayoutModel) => Boolean(findGroupIdForTab(model, tabId));
  const owner = owns(ensureTeamLoaded(fallbackKey)) ? undefined : [...layoutsByTeam].find(([, model]) => owns(model));
  const model = switchTeam(owner?.[0] ?? fallbackKey);
  const groupId = findGroupIdForTab(model, tabId);
  if (groupId) activateWorkspaceTab(groupId, tabId);
  return Boolean(groupId);
}

/** Susunan Bot yang termuat atau tersimpan; `undefined` bila Bot itu belum punya susunan. */
export function getSavedBotLayout(botId: string): WorkspaceLayoutModel | undefined {
  ensureInitialized();
  const key = botLayoutKey(botId);
  return layoutsByTeam.has(key) || detectSavedLayout(key) ? ensureTeamLoaded(key) : undefined;
}

/** `true` = penutupan ditahan (mis. suntingan belum disimpan); panggil `proceed` untuk mengulanginya. */
type CloseGuard = (tabIds: string[], proceed: () => void) => boolean;
let closeGuard: CloseGuard | null = null;

export function setCloseGuard(guard: CloseGuard): void {
  closeGuard = guard;
}

const tabIdsOf = (model: WorkspaceLayoutModel) => new Set(Object.values(model.groups).flatMap((group) => group.tabs.map((tab) => tab.id)));

function commitClose(run: () => WorkspaceLayoutModel, closed?: () => void): WorkspaceLayoutModel {
  const current = getWorkspaceLayout();
  const next = run();
  const kept = tabIdsOf(next);
  const removed = [...tabIdsOf(current)].filter((id) => !kept.has(id));
  if (removed.length && closeGuard?.(removed, () => commitClose(run, closed))) return current;
  const committed = commitModel(next);
  closed?.();
  return committed;
}

export function closeWorkspaceTab(
  groupId: string,
  tabId: string,
  options?: CloseTabOptions,
): WorkspaceLayoutModel {
  return commitClose(() => {
    const current = getWorkspaceLayout();
    const next = closeTab(current, groupId, tabId, options);
    if (next === current || next.groups[groupId]?.tabs.length) return next;
    // Panel kosong ikut ditutup; `closeGroup` membiarkan panel terakhir.
    const collapsed = closeGroup(next, groupId);
    if (collapsed === next || current.activeGroupId === groupId) return collapsed;
    return { ...collapsed, activeGroupId: current.activeGroupId };
  });
}

/** `closed` jalan sesudah tab benar-benar tertutup, juga bila sempat ditahan penjaga. */
export function closeOtherWorkspaceTabs(groupId: string, keepTabId: string, closed?: () => void): WorkspaceLayoutModel {
  return commitClose(() => closeOtherTabs(getWorkspaceLayout(), groupId, keepTabId), closed);
}

export function reorderWorkspaceTab(
  groupId: string,
  tabId: string,
  targetIndex: number,
): WorkspaceLayoutModel {
  return commitModel(reorderTab(getWorkspaceLayout(), groupId, tabId, targetIndex));
}

export function cycleWorkspaceTabMru(
  direction: "next" | "prev",
  groupId?: string,
): WorkspaceLayoutModel {
  return commitModel(cycleTabMru(getWorkspaceLayout(), direction, groupId));
}

export function commitWorkspaceTabMru(groupId?: string): WorkspaceLayoutModel {
  const layout = getWorkspaceLayout();
  const targetGroupId = groupId ?? layout.activeGroupId;
  const active = getActiveTab(layout, targetGroupId);
  if (!active) return layout;
  return commitModel(activateTab(layout, targetGroupId, active.id));
}

export function renameWorkspaceTab(
  groupId: string,
  tabId: string,
  customTitle: string | undefined,
): WorkspaceLayoutModel {
  return commitModel(renameTab(getWorkspaceLayout(), groupId, tabId, customTitle));
}

export function setWorkspaceTabColor(
  groupId: string,
  tabId: string,
  color: WorkspaceTabColor,
): WorkspaceLayoutModel {
  return commitModel(setTabColor(getWorkspaceLayout(), groupId, tabId, color));
}

export function keepWorkspaceTab(groupId: string, tabId: string): WorkspaceLayoutModel {
  return commitModel(keepTab(getWorkspaceLayout(), groupId, tabId));
}

export function togglePinWorkspaceTab(groupId: string, tabId: string): WorkspaceLayoutModel {
  return commitModel(togglePinTab(getWorkspaceLayout(), groupId, tabId));
}

export function setWorkspaceTabStatus(
  groupId: string,
  tabId: string,
  status: WorkspaceTabStatus,
): WorkspaceLayoutModel {
  return commitModel(setTabStatus(getWorkspaceLayout(), groupId, tabId, status));
}

export function setWorkspaceTabDormant(
  groupId: string,
  tabId: string,
  dormant: boolean,
): WorkspaceLayoutModel {
  return commitModel(setTabDormant(getWorkspaceLayout(), groupId, tabId, dormant));
}

export function wakeDormantWorkspaceTab(
  groupId: string,
  tabId: string,
  options?: WakeDormantOptions,
): WorkspaceLayoutModel {
  return commitModel(wakeDormantTab(getWorkspaceLayout(), groupId, tabId, options));
}

export function activateWorkspaceGroup(groupId: string): WorkspaceLayoutModel {
  return commitModel(activateGroup(getWorkspaceLayout(), groupId));
}

export function moveWorkspaceTabToGroup(
  sourceGroupId: string,
  tabId: string,
  targetGroupId: string,
  targetIndex?: number,
): WorkspaceLayoutModel {
  return commitModel(moveTabToGroup(getWorkspaceLayout(), sourceGroupId, tabId, targetGroupId, targetIndex));
}

export function splitWorkspaceGroup(
  groupId: string,
  direction: SplitDirection,
  options?: SplitGroupOptions,
): WorkspaceLayoutModel {
  return commitModel(splitGroup(getWorkspaceLayout(), groupId, direction, options));
}

export function dragWorkspaceTabToSplit(
  sourceGroupId: string,
  tabId: string,
  targetGroupId: string,
  edge: SplitEdge,
): WorkspaceLayoutModel {
  return commitModel(dragTabToSplit(getWorkspaceLayout(), sourceGroupId, tabId, targetGroupId, edge));
}

export function moveWorkspaceTabToSplit(
  sourceGroupId: string,
  tabId: string,
  edge: SplitEdge,
): WorkspaceLayoutModel {
  return commitModel(moveTabToNewSplit(getWorkspaceLayout(), sourceGroupId, tabId, edge));
}

export function resizeWorkspaceSplit(
  path: readonly number[],
  ratios: readonly number[],
): WorkspaceLayoutModel {
  return commitModel(resizeSplit(getWorkspaceLayout(), path, ratios));
}

export function resizeWorkspaceSplitDivider(
  path: readonly number[],
  dividerIndex: number,
  deltaFraction: number,
): WorkspaceLayoutModel {
  return commitModel(resizeSplitDivider(getWorkspaceLayout(), path, dividerIndex, deltaFraction));
}

export function swapWorkspaceGroups(groupIdA: string, groupIdB: string): WorkspaceLayoutModel {
  return commitModel(swapGroups(getWorkspaceLayout(), groupIdA, groupIdB));
}

export function toggleWorkspaceFillGroup(groupId: string): WorkspaceLayoutModel {
  return commitModel(toggleFillGroup(getWorkspaceLayout(), groupId));
}

export function closeWorkspaceGroup(groupId: string): WorkspaceLayoutModel {
  return commitModel(closeGroup(getWorkspaceLayout(), groupId));
}

export function applyWorkspacePreset(preset: WorkspaceBuiltInPreset): WorkspaceLayoutModel {
  return commitModel(applyPreset(getWorkspaceLayout(), preset));
}

export function resetWorkspaceProportions(): WorkspaceLayoutModel {
  return commitModel(resetProportions(getWorkspaceLayout()));
}

/** Judul tab Bot disimpan saat tab dibuka: ganti yang masih otomatis, di susunan yang termuat, Team Bot itu, dan susunan Bot itu. */
export function renameBotWorkspaceTabs(botId: string, from: string, to: string, teamId?: string): void {
  ensureInitialized();
  if (teamId) ensureTeamLoaded(teamId);
  getSavedBotLayout(botId);
  const titles = new Map([from, `${from} chat`, `${from} settings`].map((title) => [title, to + title.slice(from.length)]));
  for (const [id, model] of [...layoutsByTeam]) {
    let changed = false;
    const groups = Object.fromEntries(
      Object.entries(model.groups).map(([groupId, group]) => [
        groupId,
        {
          ...group,
          tabs: group.tabs.map((tab) => {
            const title = tab.botId === botId ? titles.get(tab.title) : undefined;
            if (!title) return tab;
            changed = true;
            return { ...tab, title };
          }),
        },
      ]),
    );
    if (changed) commitModel({ ...model, groups }, true, id);
  }
}

export function updateWorkspaceTabMeta(
  tabId: string,
  patch: {
    conversationId?: string;
    title?: string;
    status?: WorkspaceTabStatus;
    providerId?: string;
    botAvatarUrl?: string;
    /** Tab browser: URL halaman terakhir (disanitasi; hanya http/https). */
    url?: string;
  },
): WorkspaceLayoutModel {
  ensureInitialized();
  let targetTeamId = activeTeamId;
  let layout = ensureTeamLoaded(activeTeamId);
  let groupId = findGroupIdForTab(layout, tabId);
  if (!groupId) {
    for (const [id, candidate] of layoutsByTeam.entries()) {
      if (id === activeTeamId) continue;
      const found = findGroupIdForTab(candidate, tabId);
      if (found) {
        targetTeamId = id;
        layout = candidate;
        groupId = found;
        break;
      }
    }
  }
  if (!groupId) return getWorkspaceLayout();
  const group = layout.groups[groupId];
  if (!group) return layout;

  let changed = false;
  const nextPatchedProvider = patch.providerId !== undefined ? sanitizeProviderId(patch.providerId) : undefined;
  const nextPatchedAvatar = patch.botAvatarUrl !== undefined ? sanitizeBotAvatarUrl(patch.botAvatarUrl) : undefined;
  const tabs = group.tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const nextConversationId = patch.conversationId !== undefined ? patch.conversationId : tab.conversationId;
    const nextTitle = patch.title !== undefined && patch.title.trim() ? patch.title.trim() : tab.title;
    const nextStatus = patch.status !== undefined ? patch.status : tab.status;
    const nextProviderId = patch.providerId !== undefined ? nextPatchedProvider : tab.providerId;
    const nextBotAvatarUrl = patch.botAvatarUrl !== undefined ? nextPatchedAvatar : tab.botAvatarUrl;
    const nextUrl = patch.url !== undefined && tab.kind === "browser" ? sanitizeBrowserUrl(patch.url) : tab.url;
    if (
      nextConversationId === tab.conversationId &&
      nextTitle === tab.title &&
      nextStatus === tab.status &&
      nextProviderId === tab.providerId &&
      nextBotAvatarUrl === tab.botAvatarUrl &&
      nextUrl === tab.url
    ) {
      return tab;
    }
    changed = true;
    const updated: typeof tab = {
      ...tab,
      ...(nextConversationId !== undefined ? { conversationId: nextConversationId } : {}),
      title: nextTitle,
      status: nextStatus,
    };
    if (nextProviderId) updated.providerId = nextProviderId;
    else delete updated.providerId;
    if (nextBotAvatarUrl) updated.botAvatarUrl = nextBotAvatarUrl;
    else delete updated.botAvatarUrl;
    if (nextUrl !== undefined) updated.url = nextUrl;
    return updated;
  });

  if (!changed) return layout;
  return commitModel(
    {
      ...layout,
      groups: {
        ...layout.groups,
        [groupId]: { ...group, tabs },
      },
    },
    true,
    targetTeamId,
  );
}
