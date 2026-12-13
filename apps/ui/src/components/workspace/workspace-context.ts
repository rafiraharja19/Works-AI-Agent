import { createContext, useContext } from "react";
import {
  activateWorkspaceTab,
  closeWorkspaceTab,
  openNewChatWorkspaceTab,
  openOrFocusWorkspaceTab,
  reorderWorkspaceTab,
  wakeDormantWorkspaceTab,
  type OpenTabInput,
  type OpenTabOptions,
} from "@/lib/workspace";
import { startNewConversation } from "@/lib/chat-store";

export type WorkspaceActions = {
  openNewChat: (groupId?: string) => void;
  openOrFocus: (input: OpenTabInput, options?: Omit<OpenTabOptions, "dedupe">) => void;
  activateTab: (groupId: string, tabId: string) => void;
  closeTab: (groupId: string, tabId: string) => void;
  reorderTab: (groupId: string, tabId: string, targetIndex: number) => void;
  wakeTab: (groupId: string, tabId: string) => void;
};

const DEFAULT_ACTIONS: WorkspaceActions = {
  openNewChat: (groupId) => {
    openNewChatWorkspaceTab(groupId ? { groupId } : undefined);
    startNewConversation();
  },
  openOrFocus: (input, options) => {
    openOrFocusWorkspaceTab(input, options);
  },
  activateTab: activateWorkspaceTab,
  closeTab: closeWorkspaceTab,
  reorderTab: reorderWorkspaceTab,
  wakeTab: (groupId, tabId) => wakeDormantWorkspaceTab(groupId, tabId, { activate: true }),
};

export const WorkspaceActionsContext = createContext<WorkspaceActions>(DEFAULT_ACTIONS);

export function useWorkspaceActions(): WorkspaceActions {
  return useContext(WorkspaceActionsContext);
}
