import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { loadConversation, markTeamConversationsRead } from "@/lib/chat-store";
import {
  CrossTeamToastController,
  useCrossTeamSignals,
} from "@/lib/cross-team-signals";
import { notify } from "@/lib/notify";
import {
  activateWorkspaceTab,
  findGroupIdForTab,
  getTeamLayout,
  openOrFocusWorkspaceTab,
  switchTeam,
} from "@/lib/workspace";

function focusTeamTarget(params: {
  teamId: string;
  botId?: string | null;
  conversationId?: string | null;
  tabId?: string | null;
  navigate: ReturnType<typeof useNavigate>;
}) {
  const { teamId, botId, conversationId, tabId, navigate } = params;
  switchTeam(teamId);
  markTeamConversationsRead(teamId);

  if (tabId) {
    const layout = getTeamLayout(teamId);
    const groupId = findGroupIdForTab(layout, tabId);
    if (groupId) {
      activateWorkspaceTab(groupId, tabId);
      void navigate({ to: "/chat" });
      return;
    }
  }
  if (conversationId) {
    openOrFocusWorkspaceTab(
      {
        kind: "chat",
        conversationId,
        ...(botId ? { botId } : {}),
        title: "Chat",
      },
      { teamId },
    );
    void navigate({ to: "/chat" });
    void loadConversation(conversationId);
    return;
  }
  if (botId) {
    openOrFocusWorkspaceTab(
      {
        kind: "bot-chat",
        botId,
        title: "Bot chat",
      },
      { teamId },
    );
    void navigate({ to: "/chat" });
    return;
  }
  void navigate({ to: "/chat" });
}

/**
 * Jembatan headless toast lintas Team (Fase 35.5d, ADR §18.9).
 * Memantau sinyal Team latar dan memakai `notify.action` (Sonner AppToaster yang sudah ada).
 */
export function CrossTeamSignalBridge() {
  const navigate = useNavigate();
  const signals = useCrossTeamSignals();
  const controllerRef = useRef<CrossTeamToastController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new CrossTeamToastController();
  }

  useEffect(() => {
    const candidates = controllerRef.current!.evaluate({
      teams: signals.teams,
      activeTeamId: signals.activeTeamId,
      signals,
      ready: signals.isReady,
    });
    for (const candidate of candidates) {
      notify.action(candidate.title, {
        id: candidate.toastId,
        description: candidate.description,
        duration: candidate.signal === "attention" ? 8000 : 5000,
        label: "Switch",
        onClick: () =>
          focusTeamTarget({
            teamId: candidate.teamId,
            botId: candidate.botId,
            conversationId: candidate.conversationId,
            tabId: candidate.tabId,
            navigate,
          }),
      });
    }
  }, [navigate, signals]);

  return null;
}
