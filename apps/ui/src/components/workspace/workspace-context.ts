import { createContext, useContext } from "react";
import { popOutWorkspaceSideChat } from "@/lib/side-chat/window-bridge";
import {
  activateWorkspaceGroup,
  activateWorkspaceTab,
  applyWorkspacePreset,
  closeOtherWorkspaceTabs,
  closeWorkspaceTab,
  dragWorkspaceTabToSplit,
  getWorkspaceLayout,
  moveWorkspaceTabToGroup,
  moveWorkspaceTabToSplit,
  openNewChatWorkspaceTab,
  openOrFocusWorkspaceTab,
  openWorkspaceTab,
  renameWorkspaceTab,
  reorderWorkspaceTab,
  resetWorkspaceProportions,
  resizeWorkspaceSplit,
  resizeWorkspaceSplitDivider,
  setWorkspaceTabColor,
  splitWorkspaceGroup,
  swapWorkspaceGroups,
  togglePinWorkspaceTab,
  toggleWorkspaceFillGroup,
  closeWorkspaceGroup,
  wakeDormantWorkspaceTab,
  type OpenTabInput,
  type OpenTabOptions,
  type SplitDirection,
  type SplitEdge,
  type SplitGroupOptions,
  type WorkspaceBuiltInPreset,
  type WorkspaceTabColor,
} from "@/lib/workspace";
import { startNewConversation } from "@/lib/chat-store";

export type WorkspaceActions = {
  openNewChat: (groupId?: string) => void;
  openTab: (input: OpenTabInput, options?: OpenTabOptions) => void;
  openOrFocus: (input: OpenTabInput, options?: Omit<OpenTabOptions, "dedupe">) => void;
  activateTab: (groupId: string, tabId: string) => void;
  activateGroup: (groupId: string) => void;
  closeTab: (groupId: string, tabId: string) => void;
  closeOtherTabs: (groupId: string, keepTabId: string) => void;
  renameTab: (groupId: string, tabId: string, customTitle: string | undefined) => void;
  requestRenameTab: (groupId: string, tabId: string) => void;
  setTabColor: (groupId: string, tabId: string, color: WorkspaceTabColor) => void;
  togglePinTab: (groupId: string, tabId: string) => void;
  popOutSideChatTab: (groupId: string, tabId: string) => Promise<boolean>;
  reorderTab: (groupId: string, tabId: string, targetIndex: number) => void;
  moveTabToGroup: (sourceGroupId: string, tabId: string, targetGroupId: string, targetIndex?: number) => void;
  splitGroup: (groupId: string, direction: SplitDirection, options?: SplitGroupOptions) => void;
  dragTabToSplit: (sourceGroupId: string, tabId: string, targetGroupId: string, edge: SplitEdge) => void;
  moveTabToSplit: (sourceGroupId: string, tabId: string, edge: SplitEdge) => void;
  resizeSplit: (path: readonly number[], ratios: readonly number[]) => void;
  resizeSplitDivider: (path: readonly number[], dividerIndex: number, deltaFraction: number) => void;
  swapGroups: (groupIdA: string, groupIdB: string) => void;
  toggleFillGroup: (groupId: string) => void;
  closeGroup: (groupId: string) => void;
  applyPreset: (preset: WorkspaceBuiltInPreset) => void;
  resetProportions: () => void;
  wakeTab: (groupId: string, tabId: string) => void;
};

const DEFAULT_ACTIONS: WorkspaceActions = {
  openNewChat: (groupId) => {
    openNewChatWorkspaceTab(groupId ? { groupId } : undefined);
    startNewConversation();
  },
  openTab: (input, options) => {
    openWorkspaceTab(input, options);
  },
  openOrFocus: (input, options) => {
    openOrFocusWorkspaceTab(input, options);
  },
  activateTab: activateWorkspaceTab,
  activateGroup: activateWorkspaceGroup,
  closeTab: closeWorkspaceTab,
  closeOtherTabs: closeOtherWorkspaceTabs,
  renameTab: renameWorkspaceTab,
  requestRenameTab: () => undefined,
  setTabColor: setWorkspaceTabColor,
  togglePinTab: togglePinWorkspaceTab,
  popOutSideChatTab: async (groupId, tabId) => {
    const tab = getWorkspaceLayout().groups[groupId]?.tabs.find((item) => item.id === tabId);
    if (!tab) return false;
    return popOutWorkspaceSideChat(tab, groupId);
  },
  reorderTab: reorderWorkspaceTab,
  moveTabToGroup: moveWorkspaceTabToGroup,
  splitGroup: splitWorkspaceGroup,
  dragTabToSplit: dragWorkspaceTabToSplit,
  moveTabToSplit: moveWorkspaceTabToSplit,
  resizeSplit: resizeWorkspaceSplit,
  resizeSplitDivider: resizeWorkspaceSplitDivider,
  swapGroups: swapWorkspaceGroups,
  toggleFillGroup: toggleWorkspaceFillGroup,
  closeGroup: closeWorkspaceGroup,
  applyPreset: applyWorkspacePreset,
  resetProportions: resetWorkspaceProportions,
  wakeTab: (groupId, tabId) => wakeDormantWorkspaceTab(groupId, tabId, { activate: true }),
};

export const WorkspaceActionsContext = createContext<WorkspaceActions>(DEFAULT_ACTIONS);

export function useWorkspaceActions(): WorkspaceActions {
  return useContext(WorkspaceActionsContext);
}
