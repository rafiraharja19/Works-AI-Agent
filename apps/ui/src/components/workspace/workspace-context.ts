import { createContext, useContext } from "react";
import {
  activateWorkspaceGroup,
  activateWorkspaceTab,
  applyWorkspacePreset,
  closeOtherWorkspaceTabs,
  closeWorkspaceTab,
  dragWorkspaceTabToSplit,
  moveWorkspaceTabToGroup,
  moveWorkspaceTabToSplit,
  openNewChatWorkspaceTab,
  openOrFocusWorkspaceTab,
  openWorkspaceTab,
  reorderWorkspaceTab,
  resetWorkspaceProportions,
  resizeWorkspaceSplit,
  resizeWorkspaceSplitDivider,
  splitWorkspaceGroup,
  swapWorkspaceGroups,
  toggleWorkspaceFillGroup,
  wakeDormantWorkspaceTab,
  type OpenTabInput,
  type OpenTabOptions,
  type SplitDirection,
  type SplitEdge,
  type SplitGroupOptions,
  type WorkspaceBuiltInPreset,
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
  reorderTab: (groupId: string, tabId: string, targetIndex: number) => void;
  moveTabToGroup: (sourceGroupId: string, tabId: string, targetGroupId: string, targetIndex?: number) => void;
  splitGroup: (groupId: string, direction: SplitDirection, options?: SplitGroupOptions) => void;
  dragTabToSplit: (sourceGroupId: string, tabId: string, targetGroupId: string, edge: SplitEdge) => void;
  moveTabToSplit: (sourceGroupId: string, tabId: string, edge: SplitEdge) => void;
  resizeSplit: (path: readonly number[], ratios: readonly number[]) => void;
  resizeSplitDivider: (path: readonly number[], dividerIndex: number, deltaFraction: number) => void;
  swapGroups: (groupIdA: string, groupIdB: string) => void;
  toggleFillGroup: (groupId: string) => void;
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
  reorderTab: reorderWorkspaceTab,
  moveTabToGroup: moveWorkspaceTabToGroup,
  splitGroup: splitWorkspaceGroup,
  dragTabToSplit: dragWorkspaceTabToSplit,
  moveTabToSplit: moveWorkspaceTabToSplit,
  resizeSplit: resizeWorkspaceSplit,
  resizeSplitDivider: resizeWorkspaceSplitDivider,
  swapGroups: swapWorkspaceGroups,
  toggleFillGroup: toggleWorkspaceFillGroup,
  applyPreset: applyWorkspacePreset,
  resetProportions: resetWorkspaceProportions,
  wakeTab: (groupId, tabId) => wakeDormantWorkspaceTab(groupId, tabId, { activate: true }),
};

export const WorkspaceActionsContext = createContext<WorkspaceActions>(DEFAULT_ACTIONS);

export function useWorkspaceActions(): WorkspaceActions {
  return useContext(WorkspaceActionsContext);
}
