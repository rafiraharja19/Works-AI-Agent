import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Settings, ShieldCheck } from "lucide-react";
import { ChatComposer } from "@/components/chat-composer";
import { WorkspaceLandingFrame } from "@/components/chat-landing-state";
import { Button } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { BotAvatarContent } from "@/components/bots/bot-avatar";
import { BotItemsPanel, useBossItems } from "@/components/bots/bot-items-board";
import { ITEMS_RAIL_WIDTH_PX, RAIL_DOCK_QUERY, SessionRail, railInsetPx } from "@/components/inspector/session-rail";
import {
  avatarStyle,
  formatRoleTag,
  formatStyleLabel,
  formatWorkModeLabel,
  getTeamInitials,
  teamDisplayName,
  useBotDetail,
  useBotTeams,
  type BotRecord,
  type BotSummary,
  type BotTeamSummary,
} from "@/lib/bot-teams-api";
import { apiJson } from "@/lib/api";
import { toggleItemsPanel } from "@/lib/bot-items-panel";
import { draftRuntimeKey, loadConversation, refreshConversationList, setChatPrefill } from "@/lib/chat-store";
import { setConversationModel } from "@/lib/model-command";
import { notify } from "@/lib/notify";
import { useWorksChat } from "@/lib/use-works-chat";
import { cn } from "@/lib/utils";
import { closeWorkspaceTab, findGroupIdForTab, getWorkspaceLayout, openOrFocusWorkspaceTab } from "@/lib/workspace";

export type StarterPrompt = {
  title: string;
  prompt: string;
};

function starterPromptsForBot(
  bot: { name: string; role_tag?: string },
  teamName: string,
): StarterPrompt[] {
  const role = (bot.role_tag ?? "").toLowerCase();
  if (/narator|narrator|writer|penulis|script|copy/.test(role)) {
    return [
      {
        title: "Draft an outline",
        prompt: "Draft a clear outline with a strong opening hook and 3 main points for: ",
      },
      {
        title: "Refine the tone",
        prompt: "Rewrite this draft so it sounds concise, natural, and easy to read: ",
      },
      {
        title: "Generate hook ideas",
        prompt: "Give me 5 opening hook ideas for this topic: ",
      },
      {
        title: "Check pacing",
        prompt: "Review this draft and point out sections that feel slow or repetitive: ",
      },
    ];
  }
  if (/audit|review|qa|fact/.test(role)) {
    return [
      {
        title: "Check facts and sources",
        prompt: "Review these claims and list which ones need stronger sources: ",
      },
      {
        title: "Spot edge cases",
        prompt: "Audit this plan for hidden risks, assumptions, or edge cases: ",
      },
      {
        title: "Verify checklist",
        prompt: "Build a short pre-release review checklist for: ",
      },
      {
        title: "Summarize findings",
        prompt: "Turn these review notes into a ranked list of must-fix items: ",
      },
    ];
  }
  if (/code|dev|ui|backend|engineer/.test(role)) {
    return [
      {
        title: "Plan an implementation",
        prompt: "Outline the smallest clean implementation plan for: ",
      },
      {
        title: "Review a change",
        prompt: "Review this change for bugs, regressions, and simpler options: ",
      },
      {
        title: "Explain an error",
        prompt: "Help me diagnose the root cause of this error: ",
      },
      {
        title: "Write focused tests",
        prompt: "Suggest focused unit tests covering the key edge cases for: ",
      },
    ];
  }
  if (/riset|research|analis|data/.test(role)) {
    return [
      {
        title: "Compare options",
        prompt: "Compare the pros, cons, and trade-offs of these options: ",
      },
      {
        title: "Summarize key takeaways",
        prompt: "Summarize the most important points and open questions from: ",
      },
      {
        title: "Build a reading plan",
        prompt: "List the core topics and questions I should research first for: ",
      },
      {
        title: "Extract structured notes",
        prompt: "Turn these rough notes into a structured table of findings: ",
      },
    ];
  }
  return [
    {
      title: "Start a task",
      prompt: `Help me get started with this task for ${teamName}: `,
    },
    {
      title: "Draft a brief",
      prompt: "Help me turn this rough idea into a clear brief with next steps: ",
    },
    {
      title: "Review my draft",
      prompt: "Give concise feedback on how to improve this draft: ",
    },
    {
      title: "Clarify your role",
      prompt: `Help me define the goals, style, and boundaries for ${bot.name}.`,
    },
  ];
}

/** Chip layar awal Boss (mockup v3). Sengaja tanpa janji membagi tugas: delegasi baru ada di Fase 39. */
const BOSS_STARTERS = ["Plan this week", "What is stuck?", "Summarize progress", "Review open items"];

function subscribeDocked(listener: () => void) {
  const list = window.matchMedia(RAIL_DOCK_QUERY);
  list.addEventListener("change", listener);
  return () => list.removeEventListener("change", listener);
}

export type BotFirstScreenProps = {
  botId?: string;
  botName?: string;
  bot?: BotRecord | BotSummary | null;
  team?: BotTeamSummary | null;
  runtimeKey?: string | null;
  tabId?: string;
  isActivePane?: boolean;
  onSelectPrompt?: (prompt: string) => void;
  onOpenSettings?: () => void;
};

/**
 * Layar chat pertama saat pengguna membuka Bot tanpa riwayat pesan (Fase 35.6, mockup-tim-bot.html Layar 4).
 * Wawancara chat pertama `propose_bot_config` ada di irisan 35.6e.
 */
export function BotFirstScreen({
  botId,
  botName,
  bot: botProp,
  team: teamProp,
  runtimeKey: runtimeKeyProp,
  tabId,
  isActivePane = true,
  onSelectPrompt,
  onOpenSettings,
}: BotFirstScreenProps) {
  const navigate = useNavigate();
  const { teams } = useBotTeams();
  const detailQuery = useBotDetail(botProp ? undefined : botId);

  const resolvedBot = useMemo(() => {
    if (botProp) return botProp;
    if (detailQuery.data?.bot) return detailQuery.data.bot;
    if (botId) {
      for (const team of teams) {
        const match = team.bots.find((item) => item.id === botId);
        if (match) return match;
      }
    }
    return null;
  }, [botId, botProp, detailQuery.data?.bot, teams]);

  const resolvedTeam = useMemo(() => {
    if (teamProp) return teamProp;
    const recordTeamId =
      resolvedBot && "team_id" in resolvedBot ? resolvedBot.team_id : undefined;
    if (recordTeamId) {
      return teams.find((item) => item.id === recordTeamId) ?? null;
    }
    if (botId) {
      return teams.find((item) => item.bots.some((itemBot) => itemBot.id === botId)) ?? null;
    }
    return teams[0] ?? null;
  }, [botId, resolvedBot, teamProp, teams]);

  const displayName = resolvedBot?.name || botName || "Bot";
  const teamName = resolvedTeam ? teamDisplayName(resolvedTeam) : "General";
  const isBoss = Boolean(resolvedBot?.is_boss);
  const roleTag = resolvedBot?.role_tag ?? "umum";
  const roleDescription =
    (resolvedBot && "description" in resolvedBot && typeof resolvedBot.description === "string"
      ? resolvedBot.description.trim()
      : "") ||
    formatRoleTag(roleTag);

  const effectivePolicy: Record<string, unknown> | null =
    (resolvedBot && "policy" in resolvedBot && resolvedBot.policy && typeof resolvedBot.policy === "object"
      ? (resolvedBot.policy as Record<string, unknown>)
      : null) ??
    detailQuery.data?.policy ??
    null;

  const policySummary = useMemo(() => {
    const mode =
      (typeof effectivePolicy?.work_mode === "string"
        ? effectivePolicy.work_mode
        : resolvedTeam?.default_work_mode) ?? "manual";
    const style =
      (typeof effectivePolicy?.style === "string"
        ? effectivePolicy.style
        : resolvedTeam?.default_style) ?? "balanced";
    const engine =
      (typeof effectivePolicy?.engine === "string"
        ? effectivePolicy.engine
        : resolvedTeam?.default_engine) ?? "works";
    const isInherited = effectivePolicy?.work_mode_source !== "bot" && effectivePolicy?.style_source !== "bot";
    const prefix = isInherited ? `Inherits ${teamName} policy` : "Custom bot policy";
    return `${prefix} · ${formatWorkModeLabel(mode)} · ${formatStyleLabel(style)} · ${engine}`;
  }, [effectivePolicy, resolvedTeam, teamName]);

  const prompts = useMemo(
    () => starterPromptsForBot({ name: displayName, role_tag: roleTag }, teamName),
    [displayName, roleTag, teamName],
  );

  const avatarInfo = avatarStyle(resolvedBot?.color_from, resolvedBot?.color_to);
  const initials = getTeamInitials(displayName);
  const effectiveRuntimeKey = runtimeKeyProp ?? (tabId ? draftRuntimeKey(tabId) : undefined);

  const resolvedBotId = resolvedBot?.id ?? botId;
  const boss = useBossItems(resolvedBotId);
  const docked = useSyncExternalStore(subscribeDocked, () => window.matchMedia(RAIL_DOCK_QUERY).matches);

  // Tab bot-chat selalu menampilkan layar pertama, jadi percakapan pertama pindah ke tab chat ber-botId.
  const openConversationTab = useCallback(
    (conversationId: string, title: string) => {
      openOrFocusWorkspaceTab({ kind: "chat", conversationId, botId: resolvedBotId, title });
      const groupId = tabId ? findGroupIdForTab(getWorkspaceLayout(), tabId) : null;
      if (tabId && groupId) closeWorkspaceTab(groupId, tabId);
    },
    [resolvedBotId, tabId],
  );

  // 35.5b: pesan pertama HARUS lewat percakapan ber-bot_id (tanpa itu jadi chat biasa: SOUL dan izin Bot tidak berlaku).
  const lastSent = useRef("");
  // Wawancara chat pertama (35.6e): server membuat sapaan sekali per Bot; tab ini lalu berganti ke percakapan itu.
  const kickoffBotId = resolvedBot && !isBoss ? resolvedBot.id : null;
  const kickoffAsked = useRef<string | null>(null);
  useEffect(() => {
    if (!tabId || !kickoffBotId || kickoffAsked.current === kickoffBotId) return;
    kickoffAsked.current = kickoffBotId;
    void apiJson<{ conversation_id: string | null }>(`/api/bots/${encodeURIComponent(kickoffBotId)}/kickoff/start`, { method: "POST" })
      .then(({ conversation_id }) => {
        if (!conversation_id) return;
        openConversationTab(conversation_id, `${displayName} setup`);
        void loadConversation(conversation_id);
        void refreshConversationList();
      })
      .catch(() => undefined); // tanpa wawancara, layar pertama tetap bisa dipakai
  }, [tabId, kickoffBotId, displayName, openConversationTab]);

  const ensureConversation = useCallback(
    async (model: string | null) => {
      try {
        if (!resolvedBotId) throw new Error("This bot is not loaded yet.");
        const { conversation_id } = await apiJson<{ conversation_id: string }>(
          `/api/bots/${encodeURIComponent(resolvedBotId)}/conversation`,
          { method: "POST" },
        );
        if (model) await setConversationModel(conversation_id, model);
        return conversation_id;
      } catch (error) {
        setChatPrefill(lastSent.current, { runtimeKey: effectiveRuntimeKey });
        notify.error(error instanceof Error ? `Message not sent. ${error.message}` : "Message not sent.");
        return null;
      }
    },
    [effectiveRuntimeKey, resolvedBotId],
  );
  const onConversationCreated = useCallback(
    (conversationId: string) => {
      openConversationTab(conversationId, displayName);
      void refreshConversationList();
    },
    [displayName, openConversationTab],
  );

  const { send, pending, attachments, prefill, draft, incognito } = useWorksChat({
    runtimeKey: effectiveRuntimeKey,
    skipInit: true,
    onConversationCreated,
    ensureConversation,
  });

  const handleStarterClick = (prompt: string) => {
    onSelectPrompt?.(prompt);
    setChatPrefill(prompt, { runtimeKey: effectiveRuntimeKey });
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>("[data-bot-first-screen] [data-composer-input]")?.focus();
    });
  };

  const handleOpenSettings = () => {
    if (onOpenSettings) {
      onOpenSettings();
      return;
    }
    const id = botId ?? resolvedBot?.id;
    void navigate({ to: "/settings", search: { section: "teams", ...(id && resolvedTeam ? { team: resolvedTeam.id, bot: id } : {}) } });
  };

  const composer = (
    <div className="w-full">
      <ChatComposer
        variant="landing"
        runtimeKey={effectiveRuntimeKey}
        isActivePane={isActivePane}
        autoFocusKey={isActivePane && tabId ? `bot-first:${tabId}` : null}
        initialDraft={draft}
        modelConversationId={incognito ? undefined : null}
        modeConversationId={incognito ? undefined : null}
        pending={pending}
        attachments={attachments}
        prefill={prefill}
        onSend={(text) => {
          lastSent.current = text;
          return send(text);
        }}
        placeholder={isBoss ? `Message ${displayName}` : `Message ${displayName}…`}
      />
    </div>
  );

  return (
    <div className="relative flex h-full min-h-0 w-full flex-1 flex-col bg-chat-bg">
      <div
        className="flex min-h-0 flex-1 flex-col overflow-y-auto transition-[padding] duration-(--duration-base) ease-(--ease-standard) motion-reduce:transition-none"
        style={{ paddingRight: boss.team && boss.open && docked ? railInsetPx(ITEMS_RAIL_WIDTH_PX) : 0 }}
      >
        <WorkspaceLandingFrame data-bot-first-screen="" className="max-w-2xl gap-5 py-10 sm:py-12">
          {isBoss ? (
            <>
              <h2 data-bot-first-name="" className="text-center font-display text-title font-semibold text-foreground">
                What should the team work on?
              </h2>
              {composer}
              <div role="group" aria-label="Starter prompts" data-bot-starter-prompts="" className="flex flex-wrap justify-center gap-2">
                {BOSS_STARTERS.map((title) => (
                  <Button key={title} type="button" variant="secondary" size={28} data-starter-prompt="" onClick={() => handleStarterClick(title)}>
                    {title}
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col items-center gap-3">
                <span
                  aria-hidden="true"
                  style={avatarInfo.hasGradient ? { background: avatarInfo.background } : undefined}
                  className={cn(
                    "flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full text-title font-semibold select-none",
                    avatarInfo.hasGradient
                      ? avatarInfo.isLight
                        ? "text-foreground"
                        : "text-white"
                      : "border-[0.5px] border-border-strong bg-surface-2 text-foreground",
                  )}
                >
                  <BotAvatarContent avatar={resolvedBot} fallback={initials} />
                </span>

                <div className="flex flex-col items-center gap-1.5">
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <h2
                      data-bot-first-name=""
                      className="font-display text-title font-semibold text-foreground"
                    >
                      <span>{displayName}</span>
                    </h2>
                    <span className="rounded-full border-[0.5px] border-border bg-surface px-2.5 py-0.5 text-caption font-medium text-muted-foreground">
                      {teamName}
                    </span>
                  </div>
                  <p className="max-w-md text-body text-muted-foreground">{roleDescription}</p>
                </div>

                <div
                  data-bot-policy-summary=""
                  className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border-[0.5px] border-border bg-surface px-3 py-1 text-caption text-muted-foreground"
                >
                  <ShieldCheck className="icon-sm shrink-0 text-accent" strokeWidth={1.75} aria-hidden="true" />
                  <span>{policySummary}</span>
                  <Button
                    type="button"
                    variant="plain"
                    size={24}
                    onClick={handleOpenSettings}
                    className="h-5 gap-1 px-1.5 text-caption text-accent-link"
                  >
                    <Settings className="icon-sm" strokeWidth={1.75} aria-hidden="true" />
                    Settings
                  </Button>
                </div>
              </div>

              <div
                role="group"
                aria-label="Starter prompts"
                data-bot-starter-prompts=""
                className="grid w-full grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {prompts.map((item) => (
                  <UnstyledButton
                    key={item.title}
                    type="button"
                    data-starter-prompt=""
                    onClick={() => handleStarterClick(item.prompt)}
                    className="group flex min-w-0 flex-col items-start gap-1 rounded-xl border-[0.5px] border-border bg-surface px-3.5 py-2.5 text-left transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:border-border-strong hover:bg-surface-2"
                  >
                    <span className="flex w-full items-center justify-between gap-2 text-callout font-medium text-foreground">
                      <span className="truncate">{item.title}</span>
                      <ArrowUpRight
                        className="icon-sm shrink-0 text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) group-hover:text-foreground"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="line-clamp-2 text-caption text-muted-foreground">{item.prompt}</span>
                  </UnstyledButton>
                ))}
              </div>

              {composer}
            </>
          )}
        </WorkspaceLandingFrame>
      </div>
      {boss.team ? (
        <SessionRail width={ITEMS_RAIL_WIDTH_PX} open={boss.open} docked={docked} onDismiss={toggleItemsPanel} resetKey={boss.team.id}>
          <BotItemsPanel key={boss.team.id} team={boss.team} onClose={toggleItemsPanel} />
        </SessionRail>
      ) : null}
    </div>
  );
}
