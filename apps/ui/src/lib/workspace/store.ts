import { useSyncExternalStore } from "react";
import {
  activateTab,
  closeTab,
  createDefaultWorkspaceLayout,
  cycleTabMru,
  findGroupIdForTab,
  getActiveTab,
  openOrFocusTab,
  openTab,
  renameTab,
  reorderTab,
  setTabStatus,
  wakeDormantTab,
} from "./model";
import { WORKSPACE_LAYOUT_STORAGE_KEY, loadWorkspaceLayout, saveWorkspaceLayout } from "./persistence";
import type {
  CloseTabOptions,
  OpenTabInput,
  OpenTabOptions,
  WakeDormantOptions,
  WorkspaceLayoutModel,
  WorkspaceTabStatus,
} from "./types";

const listeners = new Set<() => void>();
const SERVER_SNAPSHOT: WorkspaceLayoutModel = createDefaultWorkspaceLayout();

let initialized = false;
let restoredFromStorage = false;
let currentModel: WorkspaceLayoutModel = SERVER_SNAPSHOT;

function detectSavedLayout(): boolean {
  try {
    return typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage !== null
      ? Boolean(globalThis.localStorage.getItem(WORKSPACE_LAYOUT_STORAGE_KEY))
      : false;
  } catch {
    return false;
  }
}

function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;
  restoredFromStorage = detectSavedLayout();
  currentModel = loadWorkspaceLayout();
}

function notifyListeners(): void {
  for (const listener of listeners) listener();
}

function commitModel(next: WorkspaceLayoutModel, persist = true): WorkspaceLayoutModel {
  ensureInitialized();
  if (next === currentModel) return currentModel;
  currentModel = next;
  if (persist) saveWorkspaceLayout(next);
  notifyListeners();
  return currentModel;
}

export function getWorkspaceLayout(): WorkspaceLayoutModel {
  ensureInitialized();
  return currentModel;
}

export function hadSavedWorkspaceLayout(): boolean {
  ensureInitialized();
  return restoredFromStorage;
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
  restoredFromStorage = detectSavedLayout();
  currentModel = loadWorkspaceLayout();
  notifyListeners();
  return currentModel;
}

export function resetWorkspaceStore(model?: WorkspaceLayoutModel): WorkspaceLayoutModel {
  if (model) {
    initialized = true;
    restoredFromStorage = false;
    currentModel = model;
    saveWorkspaceLayout(model);
    notifyListeners();
    return currentModel;
  }
  return reloadWorkspaceLayoutFromStorage();
}

export function replaceWorkspaceLayout(model: WorkspaceLayoutModel): WorkspaceLayoutModel {
  return commitModel(model);
}

export function openWorkspaceTab(input: OpenTabInput, options?: OpenTabOptions): WorkspaceLayoutModel {
  return commitModel(openTab(getWorkspaceLayout(), input, options));
}

export function openOrFocusWorkspaceTab(
  input: OpenTabInput,
  options?: Omit<OpenTabOptions, "dedupe">,
): WorkspaceLayoutModel {
  return commitModel(openOrFocusTab(getWorkspaceLayout(), input, options));
}

export function openNewChatWorkspaceTab(
  options?: Omit<OpenTabOptions, "dedupe">,
): { model: WorkspaceLayoutModel; tabId: string | null } {
  const prev = getWorkspaceLayout();
  const next = openTab(prev, { kind: "chat", title: "New chat" }, options);
  const committed = commitModel(next);
  const active = getActiveTab(committed, options?.groupId);
  return { model: committed, tabId: active?.id ?? null };
}

export function activateWorkspaceTab(groupId: string, tabId: string): WorkspaceLayoutModel {
  return commitModel(activateTab(getWorkspaceLayout(), groupId, tabId));
}

export function closeWorkspaceTab(
  groupId: string,
  tabId: string,
  options?: CloseTabOptions,
): WorkspaceLayoutModel {
  return commitModel(closeTab(getWorkspaceLayout(), groupId, tabId, options));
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

export function setWorkspaceTabStatus(
  groupId: string,
  tabId: string,
  status: WorkspaceTabStatus,
): WorkspaceLayoutModel {
  return commitModel(setTabStatus(getWorkspaceLayout(), groupId, tabId, status));
}

export function wakeDormantWorkspaceTab(
  groupId: string,
  tabId: string,
  options?: WakeDormantOptions,
): WorkspaceLayoutModel {
  return commitModel(wakeDormantTab(getWorkspaceLayout(), groupId, tabId, options));
}

export function updateWorkspaceTabMeta(
  tabId: string,
  patch: { conversationId?: string; title?: string; status?: WorkspaceTabStatus },
): WorkspaceLayoutModel {
  const layout = getWorkspaceLayout();
  const groupId = findGroupIdForTab(layout, tabId);
  if (!groupId) return layout;
  const group = layout.groups[groupId];
  if (!group) return layout;

  let changed = false;
  const tabs = group.tabs.map((tab) => {
    if (tab.id !== tabId) return tab;
    const nextConversationId = patch.conversationId !== undefined ? patch.conversationId : tab.conversationId;
    const nextTitle = patch.title !== undefined && patch.title.trim() ? patch.title.trim() : tab.title;
    const nextStatus = patch.status !== undefined ? patch.status : tab.status;
    if (
      nextConversationId === tab.conversationId &&
      nextTitle === tab.title &&
      nextStatus === tab.status
    ) {
      return tab;
    }
    changed = true;
    return {
      ...tab,
      ...(nextConversationId !== undefined ? { conversationId: nextConversationId } : {}),
      title: nextTitle,
      status: nextStatus,
    };
  });

  if (!changed) return layout;
  return commitModel({
    ...layout,
    groups: {
      ...layout.groups,
      [groupId]: { ...group, tabs },
    },
  });
}
