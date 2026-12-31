import { Fragment, type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Info } from "lucide-react";
import { animate, useReducedMotion } from "framer-motion";
import { ActivityRunStatus } from "@/components/activity/activity-run-status";
import { BotProposalCard, SkipInterviewButton, useBotProposals, type BotProposal } from "@/components/bots/bot-proposals";
import { SteerNote } from "@/components/activity/steer-note";
import { isInlineArtifact } from "@/components/chat-artifact-block";
import { ChatArchiveBanner } from "@/components/chat-archive-dialog";
import { ChatBrowserBanner } from "@/components/chat-browser-banner";
import { ChapterDivider, ChapterToc, ChaptersProvider, TOC_WIDE_MIN_PX, useChaptersState } from "@/components/chat-chapters";
import { ChatComposer } from "@/components/chat-composer";
import { ChatDock } from "@/components/chat-dock";
import { ChatDropZone } from "@/components/chat-dropzone";
import { ChatExplainMarkers } from "@/components/chat-explain-markers";
import { ChatFileChanges } from "@/components/chat-file-changes";
import { ChatFilePreviewPanel } from "@/components/chat-file-preview-panel";
import { ChatForkOrigin } from "@/components/chat-fork-origin";
import { ChatGoalBar } from "@/components/chat-goal-bar";
import { ChatLandingState, LandingGreetingGhost, landingSnapshot } from "@/components/chat-landing-state";
import { ChatMessageItem } from "@/components/chat-message-item";
import { ChatMessageRail } from "@/components/chat-message-rail";
import { ChatMessageViewport, VIRTUALIZE_AFTER } from "@/components/chat-message-viewport";
import { ChatNotice } from "@/components/chat-notice";
import { OpeningChatSkeleton } from "@/components/chat-skeletons";
import { ChatSteerStrip } from "@/components/chat-steer-strip";
import { ChatTodoProgress } from "@/components/chat-todo-progress";
import { ChatToolbarActions } from "@/components/chat-toolbar-actions";
import { ConversationMenu } from "@/components/conversation-menu";
import { DockHint } from "@/components/dock-hint";
import { FeatureBoundary } from "@/components/feature-boundary";
import { FolderTrust } from "@/components/folder-trust";
import { FromSideChatCard } from "@/components/from-side-chat-card";
import { BackgroundTasksCard } from "@/components/inspector/background-tasks-card";
import { BrowserActivityCard } from "@/components/inspector/browser-activity-card";
import { ConnectorsCard } from "@/components/inspector/connectors-card";
import { ContextCard } from "@/components/inspector/context-card";
import { EnvironmentCard } from "@/components/inspector/environment-card";
import { FilesCard } from "@/components/inspector/files-card";
import { SESSION_RAIL_INSET_PX, SESSION_RAIL_PUSH_CSS, SessionRail, railNeedsAutoClose, writeRailOpen } from "@/components/inspector/session-rail";
import { SourcesCard } from "@/components/inspector/sources-card";
import { SubagentsCard } from "@/components/inspector/subagents-card";
import { cardKind } from "@/components/question-card/card-utils";
import { QuestionAnswered, QuestionCancelled, QuestionCard } from "@/components/question-card/question-card";
import { RuleSavedRow } from "@/components/question-card/rule-panel";
import { SecretCard } from "@/components/secret-card/secret-card";
import { SecretKeyBanner } from "@/components/secret-key-warning";
import { useHealth } from "@/components/settings/diagnostics-section";
import { SetupBanner } from "@/components/setup-banner";
import { SideQueueBubbles } from "@/components/side-queue-bubbles";
import { BotQueuePanel, botQueueKey } from "@/components/bots/bot-queue-panel";
import { ApiError } from "@/lib/api";
import { botQueueApi } from "@/lib/bot-items-api";
import { StyleDashboard } from "@/components/style-dashboard";
import { buttonVariants } from "@/components/ui/button";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useWorkspaceActions } from "@/components/workspace";
import { prefersReducedMotion } from "@/lib/appearance";
import { apiJson } from "@/lib/api";
import { backgroundApi } from "@/lib/bg-command";
import { buildConversationExport, downloadExport, type ConversationExportFormat } from "@/lib/chat-export";
import { pickNotice, useOffline } from "@/lib/chat-notice";
import { NOTIFICATION_FOCUS_EVENT } from "@/lib/chat-notifications";
import type { AskUserQuestionAnswerInput, AskUserQuestionItem } from "@/lib/chat-sse";
import {
  archiveConversation,
  draftRuntimeKey,
  ensureConversationRuntimeLoaded,
  forkConversationAt,
  getChatDraftScope,
  loadConversation,
  moveTurnToBackground,
  refreshActiveConversationMessages,
  renameConversationTitle,
  setChatPrefill,
  getConversationRuntime,
  setRuntimePendingMode,
  setRuntimePendingModel,
  settleExpiredQuestion,
  toggleIncognito,
  useConversationRuntime,
} from "@/lib/chat-store";
import { compactConversation } from "@/lib/compact-command";
import { contextApi } from "@/lib/context-usage";
import { listMessages } from "@/lib/conversations";
import { closeFilePreview, openFilePreview, useFilePreview, type ArtifactEntry } from "@/lib/file-preview";
import { goalApi, type GoalCommand } from "@/lib/goal-command";
import { highlightMessage } from "@/lib/highlight-message";
import { learnFromSource } from "@/lib/learn-command";
import { marginCardsAllowed, useMarginExplain, visibleChatCount } from "@/lib/margin-explain";
import { getConversationModel, resolveModelArg, setConversationModel, type SelectableModel } from "@/lib/model-command";
import { TWEEN_BASE } from "@/lib/motion";
import { errorCode, notify } from "@/lib/notify";
import { pluginCommandsApi } from "@/lib/plugin-commands-api";
import { budgetApi, type CardRule } from "@/lib/settings-api";
import { openSideChatMessage, openSideChatTab } from "@/lib/side-chat/open";
import { useSourceFocus } from "@/lib/source-highlight";
import { clearSteer, markSteerStopped, removeSteer, sendSteer, subscribeSteerUnused, useSteerNotes } from "@/lib/steer-store";
import { settleTurnMinHeight, shouldDropTurnSpacer } from "@/lib/turn-spacer";
import { useWorksChat } from "@/lib/use-works-chat";
import { workModeApi, type WorkMode } from "@/lib/work-mode";
import { useSettingLines } from "@/lib/setting-changes";
import { updateWorkspaceTabMeta, type WorkspaceTab } from "@/lib/workspace";

// 5.8b (mockup 5.8a): jendela ≥ 1280 → rail melayang menyisihkan ruang (padding); di bawahnya rail menjadi panel overlay tanpa menggeser kolom.
/** Satu toast untuk langkah kirim yang gagal: sebab (beserta kodenya) dulu, lalu yang sudah diterapkan. `code: ""` supaya kode tidak ditempel lagi di ujung. */
function notifyStep(applied: string | undefined, message: string, options?: { cause: unknown }) {
  const code = applied ? errorCode(options?.cause) : null;
  const text = applied ? `${message.replace(/\.?$/, code ? ` (${code}).` : ".")} Already applied: ${applied}. Your message was not sent.` : message;
  if (options) notify.error(text, applied ? { ...options, code: "" } : options);
  else notify.error(text);
}

const RAIL_DOCK_QUERY = `(min-width: ${1280}px)`;

/** Posisi gulir per panel chat yang harus dipulihkan setelah Settings ditutup. */
const scrollKeptForSettings = new Map<string, number>();

/** Cari `[data-composer-input]` di dalam pane aktif (`data-pane-group`), jatuh ke dokumen bila di luar split view. */
export function findActiveComposerInput(groupId?: string | null): HTMLElement | null {
  if (groupId) {
    const escaped = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(groupId) : groupId.replace(/"/g, '\\"');
    const scoped = document.querySelector<HTMLElement>(`[data-pane-group="${escaped}"] [data-composer-input]`);
    if (scoped) return scoped;
  }
  return (
    document.querySelector<HTMLElement>('[data-pane-group][data-active-pane="true"] [data-composer-input]') ??
    document.querySelector<HTMLElement>("[data-composer-input]")
  );
}

export function focusActiveComposer(groupId?: string | null) {
  findActiveComposerInput(groupId)?.focus();
  window.requestAnimationFrame(() => findActiveComposerInput(groupId)?.focus());
}

export function paneRuntimeKey(tab: WorkspaceTab): string {
  return tab.conversationId ?? draftRuntimeKey(tab.id);
}

export type ChatPaneContentProps = {
  groupId: string;
  tab: WorkspaceTab;
  isActive: boolean;
  visiblePanes: number;
  isFilled: boolean;
  railOpen: boolean;
  onToggleRail: () => void;
  onOpenRail: () => void;
  tocOpenSignal?: number;
  onHasChaptersChange?: (has: boolean) => void;
};

/**
 * Konten chat penuh per pane (ADR §17.3 / 34.17e): membaca dan menulis ke runtime percakapan atau drafnya sendiri
 * sehingga beberapa pane dapat dipakai dan streaming bersamaan, serta mencerminkan percakapan yang sama (O-B).
 */
export function ChatPaneContent({
  groupId,
  tab,
  isActive,
  visiblePanes,
  isFilled,
  railOpen,
  onToggleRail,
  onOpenRail,
  tocOpenSignal = 0,
  onHasChaptersChange,
}: ChatPaneContentProps) {
  const runtimeKey = paneRuntimeKey(tab);
  const shouldReduceMotion = useReducedMotion();
  const workspaceActions = useWorkspaceActions();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();

  const onConversationCreated = useCallback(
    (newConversationId: string) => {
      updateWorkspaceTabMeta(tab.id, { conversationId: newConversationId });
    },
    [tab.id],
  );

  // Muat riwayat percakapan pane ini (aktif maupun tidak aktif) bila belum dimuat di runtime.
  useEffect(() => {
    if (tab.conversationId) {
      void ensureConversationRuntimeLoaded(tab.conversationId);
    }
  }, [tab.conversationId]);

  const {
    messages: allMessages,
    pending,
    send,
    retry,
    repairDiagram,
    attachments,
    prefill,
    draft,
    lastRequest,
    conversationId,
    activeConversation,
    tree,
    treeBusy,
    treeStale,
    treeRecoveryExhausted,
    incognito,
    respondToAction,
    activeQuestion,
    busyError,
    clearBusyError,
    chatStreaming,
    openingConversation,
    respondToAskUserQuestion,
    closeActiveQuestion,
    cancelStream,
    userName: _userName,
  } = useWorksChat({
    runtimeKey,
    skipInit: !isActive || Boolean(tab.conversationId),
    onConversationCreated,
  });

  // 14c-6: baris pesan user bertanda steer tampil lewat item aktivitas di tengah giliran, bukan sebagai gelembung sendiri.
  const messages = useMemo(() => allMessages.filter((m) => !(m.role === "user" && m.stages?.includes("steer"))), [allMessages]);
  const settingNotes = useSettingLines(incognito ? null : conversationId, messages);
  const handlePreviewSend = useCallback((text: string) => {
    void send(text);
  }, [send]);

  const [completedQuestions, setCompletedQuestions] = useState<{
    scope: string;
    botMessageId: string;
    questions: AskUserQuestionItem[];
    answers: AskUserQuestionAnswerInput[];
  } | null>(null);
  const [cancelledQuestion, setCancelledQuestion] = useState<{ scope: string; botMessageId: string; question: string } | null>(null);
  const [savedRules, setSavedRules] = useState<{ scope: string; botMessageId: string; pendingId: string; rule: CardRule }[]>([]);

  const botProposals = useBotProposals(incognito ? null : conversationId, pending);
  // Kartu duduk di bawah jawaban pertama yang selesai setelah usulan dibuat; sisanya di akhir percakapan.
  const proposalsByMessage = new Map<string, BotProposal[]>();
  const unanchoredProposals: BotProposal[] = [];
  for (const proposal of botProposals.proposals) {
    const anchor = messages.find((m) => m.role === "bot" && !m.streaming && m.createdAt >= Date.parse(proposal.created_at));
    if (anchor) proposalsByMessage.set(anchor.id, [...(proposalsByMessage.get(anchor.id) ?? []), proposal]);
    else unanchoredProposals.push(proposal);
  }

  const health = useHealth();
  const offline = useOffline() || health.isError;
  const contextUsage = useQuery({
    queryKey: ["context", conversationId],
    queryFn: () => contextApi.get(conversationId as string),
    enabled: Boolean(conversationId) && !incognito,
    staleTime: 30_000,
    retry: false,
  }).data;
  const contextRatio = contextUsage?.limit_tokens ? contextUsage.used_tokens / contextUsage.limit_tokens : null;
  const reconnecting = messages.some((m) => m.role === "bot" && m.streaming && m.reconnecting);
  const budgetStatus = useQuery({
    queryKey: ["budget", "status"],
    queryFn: budgetApi.status,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  }).data;
  const noticeKind = pickNotice({
    offline,
    reconnecting,
    turnActive: chatStreaming && !activeQuestion,
    budgetOver: budgetStatus?.state === "over",
    contextRatio,
  });
  const turnInBackground =
    useQuery({
      queryKey: ["background", conversationId],
      queryFn: () => backgroundApi.list(),
      enabled: Boolean(conversationId) && !incognito,
      refetchInterval: (query) => (query.state.data?.some((run) => run.status === "running") ? 4000 : false),
      select: (runs) => runs.some((run) => run.status === "running" && run.conversation_id === conversationId && run.source_conversation_id === conversationId),
    }).data === true;
  const pluginCommands = useQuery({ queryKey: ["plugin-commands"], queryFn: pluginCommandsApi.list, staleTime: 60_000, retry: false }).data;

  const [slashHint, setSlashHint] = useState<string | null>(null);
  // `false` = gagal: composer menghentikan urutan kirim dan mengembalikan isi kolom (38.2b2).
  const runModel = async (arg?: string, applied?: string): Promise<void | boolean> => {
    if (!arg) {
      setSlashHint("Type a model name after /model");
      return;
    }
    if (incognito) {
      notifyStep(applied, "Send a message first. Choosing a model works on a saved conversation, not on incognito chats.");
      return false;
    }
    try {
      // New chat belum punya percakapan: pilihan disimpan tertunda, seperti pemilih model.
      const state = conversationId
        ? await getConversationModel(conversationId)
        : { model: null, available: (await apiJson<{ selectable?: SelectableModel[] }>("/api/models")).selectable ?? [] };
      const choice = resolveModelArg(arg, state.available);
      if (choice.kind === "unknown") {
        notifyStep(applied, "That model is not available. Type /model to see the list.");
        return false;
      }
      const next = choice.kind === "auto" ? null : choice.id;
      if (!conversationId) {
        setRuntimePendingModel(runtimeKey, next);
        return;
      }
      if (next === state.model) return;
      await setConversationModel(conversationId, next);
      await queryClient.invalidateQueries({ queryKey: ["conversation-model", conversationId] });
    } catch (error) {
      notifyStep(applied, "Could not change the model.", { cause: error });
      return false;
    }
  };
  const runMode = async (next: WorkMode): Promise<void | boolean> => {
    try {
      if (incognito) {
        notify.error("Could not change the mode.");
        return false;
      }
      if (!conversationId) {
        setRuntimePendingMode(runtimeKey, next);
        return;
      }
      await workModeApi.set(conversationId, next);
      await queryClient.invalidateQueries({ queryKey: ["work-mode"] });
    } catch (error) {
      notify.error("Could not change the mode.", { cause: error });
      return false;
    }
  };
  const runLearn = async (source?: string, applied?: string): Promise<void | boolean> => {
    if (!source) {
      setSlashHint("Type a folder or URL after /learn");
      return;
    }
    try {
      await learnFromSource(source);
    } catch (error) {
      notifyStep(applied, error instanceof Error && error.message ? error.message : "Could not learn from that source.", { cause: error });
      return false;
    }
  };
  // `false` = tidak tersimpan: composer mengembalikan teks beserta chip skill.
  const runGoal = async (command: GoalCommand, skills?: string[], applied?: string): Promise<void | boolean> => {
    if (command.kind === "status") {
      setSlashHint("Type a goal after /goal");
      return;
    }
    if (incognito || !conversationId) {
      notifyStep(applied, "Send a first message, then set the goal.");
      return false;
    }
    try {
      if (command.kind === "set") {
        await goalApi.set(conversationId, command.text, skills);
      } else if (command.kind === "clear") {
        await goalApi.clear(conversationId);
      }
      await queryClient.invalidateQueries({ queryKey: ["goal", conversationId] });
    } catch (error) {
      notifyStep(applied, error instanceof Error && error.message ? error.message : "No goal here. Type /goal followed by what you want finished.", { cause: error });
      return false;
    }
  };
  const runBackground = async (instruction?: string, skills?: string[], applied?: string): Promise<void | boolean> => {
    if (!instruction) {
      setSlashHint("Type a task after /bg");
      return;
    }
    try {
      await backgroundApi.start(instruction, incognito ? null : conversationId, skills);
      await queryClient.invalidateQueries({ queryKey: ["inbox"] });
    } catch (error) {
      notifyStep(applied, error instanceof Error && error.message ? error.message : "Could not start the background task.", { cause: error });
      return false;
    }
  };
  const runCompact = async (focus?: string, applied?: string): Promise<void | boolean> => {
    if (pending || activeQuestion) {
      setSlashHint("Wait for this answer to finish before compacting");
      if (applied) notifyStep(applied, "Wait for this answer to finish before compacting");
      return false;
    }
    if (incognito || !conversationId) {
      notifyStep(applied, "Send a message first. Compaction works on a saved conversation, not on incognito chats.");
      return false;
    }
    try {
      const result = await compactConversation(conversationId, focus);
      if (!result.compacted) {
        if (result.reason === "summary_rejected") notifyStep(applied, "The summary was not saved because it left out a decision. Nothing changed; try again.");
        else if (result.reason === "summary_disabled") notifyStep(applied, "Conversation summaries are turned off.");
        if (result.reason === "summary_rejected" || result.reason === "summary_disabled") return false;
      }
    } catch (error) {
      notifyStep(applied, "Could not shorten this conversation's history.", { cause: error });
      return false;
    }
  };
  const latestAnswerId = () => [...messages].reverse().find((message) => message.role === "bot" && !message.streaming && !message.error && message.text.trim())?.id;
  const openBtw = async (anchorMessageId?: string) => {
    if (!conversationId || incognito) return;
    const anchor = anchorMessageId ?? latestAnswerId();
    if (!anchor) {
      notify.error("Send a message first so there is an answer to discuss.");
      return;
    }
    const message = openSideChatMessage(await openSideChatTab(conversationId, workspaceActions.openTab, { anchorMessageId: anchor }));
    if (message) notify.error(message);
  };

  const paneRuntime = useConversationRuntime(runtimeKey);
  const queueBotId = incognito ? undefined : (paneRuntime.conversation?.bot_id ?? tab.botId);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const contentRef = useRef<HTMLDivElement>(null);
  const [turnMinHeight, setTurnMinHeight] = useState<number | undefined>(undefined);
  const prevMessageCountRef = useRef(0);
  const keptScrollRef = useRef(scrollKeptForSettings.get(runtimeKey));
  useLayoutEffect(() => {
    scrollKeptForSettings.delete(runtimeKey);
    return () => {
      // Sengaja dibaca saat cleanup: ref anak baru dilepas sesudahnya, dan wadah gulir bisa belum ada saat effect jalan.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      const el = scrollRef.current;
      // Settings menggantikan halaman ini; posisi baca disimpan bila pembaca tidak sedang di dasar.
      if (el && router.state.location.pathname === "/settings" && el.scrollHeight - el.scrollTop - el.clientHeight >= 48) scrollKeptForSettings.set(runtimeKey, el.scrollTop);
    };
  }, [router, runtimeKey]);
  const prevFirstMessageIdRef = useRef<string | null>(null);
  const lastUserMessageIdRef = useRef<string | null>(null);
  const [railDocked, setRailDocked] = useState(() => window.matchMedia(RAIL_DOCK_QUERY).matches);
  const branchScope = tree ? `${tree.conversationId}:${tree.activeLeafId ?? "root"}` : runtimeKey;
  useEffect(() => {
    if (isActive) closeFilePreview();
    setCompletedQuestions(null);
    setCancelledQuestion(null);
    setSlashHint(null);
  }, [branchScope, isActive]);

  const [railAutoClosed, setRailAutoClosed] = useState(false);
  const [areaWidth, setAreaWidth] = useState(0);
  const chatAreaRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dock = dockRef.current;
    const page = dock?.closest<HTMLElement>("[data-chat-page]");
    if (!dock || !page) return;
    const observer = new ResizeObserver(() => page.style.setProperty("--dock-h", `${dock.offsetHeight}px`));
    observer.observe(dock);
    return () => observer.disconnect();
  });

  const railWanted = railOpen && !railAutoClosed;
  const handleToggleRail = () => {
    if (railAutoClosed) {
      setRailAutoClosed(false);
      return;
    }
    onToggleRail();
  };

  const citeSeq = useSourceFocus()?.seq;
  const seenCiteSeq = useRef(citeSeq);
  useEffect(() => {
    if (!isActive || citeSeq === seenCiteSeq.current) return;
    seenCiteSeq.current = citeSeq;
    setRailAutoClosed(false);
    onOpenRail();
  }, [citeSeq, isActive, onOpenRail]);

  const previewFile = useFilePreview();
  const marginExplain = useMarginExplain();
  const artifactEntries: ArtifactEntry[] = messages.flatMap((m) =>
    (m.artifacts ?? []).flatMap((artifact, artifactIndex) => {
      const type = typeof artifact.type === "string" ? artifact.type : "";
      if (type === "action" || type === "suggestions") return [];
      return [{ id: `${m.id}:${artifactIndex}`, messageId: m.id, artifact }];
    }),
  );
  const seenArtifactIdsRef = useRef<Set<string>>(new Set());
  const lastConversationIdRef = useRef<string | null | undefined>(undefined);
  const lastFirstMessageIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!isActive) return;
    const qualifying = artifactEntries.filter((entry) => !isInlineArtifact(entry.artifact));
    const firstMessageId = messages[0]?.id;
    const idChanged = lastConversationIdRef.current !== conversationId;
    const isSettlingNewConversationId =
      idChanged &&
      lastConversationIdRef.current === null &&
      firstMessageId !== undefined &&
      firstMessageId === lastFirstMessageIdRef.current;
    lastConversationIdRef.current = conversationId;
    lastFirstMessageIdRef.current = firstMessageId;
    if (idChanged && !isSettlingNewConversationId) {
      seenArtifactIdsRef.current = new Set(qualifying.map((entry) => entry.id));
      closeFilePreview();
      return;
    }
    const newOnes = qualifying.filter((entry) => !seenArtifactIdsRef.current.has(entry.id));
    if (newOnes.length === 0) return;
    newOnes.forEach((entry) => seenArtifactIdsRef.current.add(entry.id));
    if (!previewFile) {
      const latest = newOnes[newOnes.length - 1]!;
      openFilePreview({
        kind: "artifact",
        artifact: latest.artifact,
        id: latest.id,
        messageId: latest.messageId,
      });
    }
  }, [messages, artifactEntries, conversationId, previewFile, isActive]);

  const isLanding = messages.length === 0 && !chatStreaming;
  const inspectorOff = isLanding && !openingConversation;
  // 37.3: layar awal dan dock sama-sama memasangnya, supaya dialog muncul sebelum giliran pertama.
  const folderTrust = incognito ? null : <FolderTrust key={conversationId ?? ""} conversationId={conversationId} active={isActive} pending={pending} />;
  const railShown = railWanted && !inspectorOff;

  const wasLandingRef = useRef(isLanding);
  const [greetingGhost, setGreetingGhost] = useState<typeof landingSnapshot.greeting>(null);
  useLayoutEffect(() => {
    const was = wasLandingRef.current;
    wasLandingRef.current = isLanding;
    if (!was || isLanding || shouldReduceMotion || prefersReducedMotion()) return;
    const composer = chatAreaRef.current?.querySelector<HTMLElement>("[data-chat-composer]");
    const delta = landingSnapshot.composerTop - (composer?.getBoundingClientRect().top ?? 0);
    const dock = composer?.closest<HTMLElement>("[data-chat-dock]");
    if (dock && delta) animate(dock, { y: [delta, 0] }, TWEEN_BASE);
    if (landingSnapshot.greeting) setGreetingGhost(landingSnapshot.greeting);
  }, [isLanding, shouldReduceMotion]);

  useEffect(() => {
    if (isActive && isLanding) closeFilePreview();
  }, [isActive, isLanding]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const alignTurnStart = useCallback(
    (userMessageId: string) => {
      window.requestAnimationFrame(() => {
        const container = scrollRef.current;
        const content = contentRef.current;
        const anchor = content?.querySelector<HTMLElement>(`[id="msg-${CSS.escape(userMessageId)}"]`);
        if (!container || !content || !anchor) return;
        if (!pendingRef.current) {
          setTurnMinHeight(undefined);
          return;
        }
        const anchorTop = anchor.getBoundingClientRect().top - content.getBoundingClientRect().top;
        setTurnMinHeight(anchorTop + container.clientHeight);
        window.requestAnimationFrame(() => {
          const target =
            container.scrollTop +
            (anchor.getBoundingClientRect().top - container.getBoundingClientRect().top) -
            16;
          container.scrollTo({
            top: Math.max(0, target),
            behavior: shouldReduceMotion ? "auto" : "smooth",
          });
        });
      });
    },
    [shouldReduceMotion],
  );

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const update = () => {
      const scroller = scrollRef.current;
      if (scroller) setAtBottom(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 48);
    };
    const observer = new ResizeObserver(update);
    observer.observe(content);
    update();
    return () => observer.disconnect();
  }, [isLanding]);

  useEffect(() => {
    const previousCount = prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;
    const firstId = messages[0]?.id ?? null;
    const previousFirstId = prevFirstMessageIdRef.current;
    prevFirstMessageIdRef.current = firstId;
    const lastUser = [...messages].reverse().find((message) => message.role === "user");
    const lastUserId = lastUser?.id ?? null;
    const previousUserId = lastUserMessageIdRef.current;
    lastUserMessageIdRef.current = lastUserId;
    if (messages.length === 0) {
      setTurnMinHeight(undefined);
      return;
    }
    const kept = keptScrollRef.current;
    if (kept !== undefined) {
      keptScrollRef.current = undefined;
      window.requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: kept, behavior: "auto" }));
      return;
    }
    if (!lastUserId || lastUserId === previousUserId) return;
    const sameThread = previousCount === 0 || firstId === previousFirstId;
    const isNewTurn = pending
      ? sameThread
      : previousCount > 0 && sameThread && messages.length - previousCount <= 2;
    if (isNewTurn) {
      alignTurnStart(lastUserId);
      return;
    }
    setTurnMinHeight(undefined);
    scrollToBottom("auto");
  }, [messages, pending, alignTurnStart, scrollToBottom]);

  useEffect(() => {
    const dockList = window.matchMedia(RAIL_DOCK_QUERY);
    const updateDock = () => setRailDocked(dockList.matches);
    updateDock();
    dockList.addEventListener("change", updateDock);
    return () => dockList.removeEventListener("change", updateDock);
  }, []);

  useEffect(() => {
    const element = chatAreaRef.current;
    if (!element) return;
    let frame = 0;
    const measure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setAreaWidth(element.offsetWidth));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, []);

  const railNeedsClose = railNeedsAutoClose(railDocked, areaWidth);
  useEffect(() => {
    setRailAutoClosed(railNeedsClose && railOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat kebutuhan menutup berubah
  }, [railNeedsClose]);

  useEffect(() => {
    if (!isActive) return;
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ messageId: string }>).detail;
      if (!detail?.messageId) return;
      window.requestAnimationFrame(() => highlightMessage(detail.messageId));
    };
    window.addEventListener(NOTIFICATION_FOCUS_EVENT, handler);
    return () => window.removeEventListener(NOTIFICATION_FOCUS_EVENT, handler);
  }, [isActive]);

  const measureTurnSpacer = useCallback(() => {
    const container = scrollRef.current;
    const content = contentRef.current;
    if (!container || !content) return null;
    const last = content.lastElementChild;
    const contentTop = content.getBoundingClientRect().top;
    const naturalHeight = last
      ? last.getBoundingClientRect().bottom - contentTop + parseFloat(getComputedStyle(content).paddingBottom)
      : content.offsetHeight;
    const contentOffsetTop =
      content.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    return { naturalHeight, scrollTop: container.scrollTop, clientHeight: container.clientHeight, contentOffsetTop };
  }, []);

  useEffect(() => {
    if (pending || turnMinHeight === undefined) return;
    const m = measureTurnSpacer();
    if (!m) return;
    const next = settleTurnMinHeight(m);
    if (next === undefined || Math.abs(next - turnMinHeight) > 1) setTurnMinHeight(next);
  }, [pending, turnMinHeight, messages, measureTurnSpacer]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
    if (turnMinHeight !== undefined && !pending) {
      const m = measureTurnSpacer();
      if (m && shouldDropTurnSpacer(m)) setTurnMinHeight(undefined);
    }
  };

  const currentScope = getChatDraftScope(runtimeKey);
  const submitAnswers = async (answers: AskUserQuestionAnswerInput[], rule?: CardRule): Promise<boolean> => {
    const asked = activeQuestion;
    if (!asked) return false;
    const scope = getChatDraftScope(runtimeKey);
    const sent = await respondToAskUserQuestion(answers, rule, () => {
      if (rule) setSavedRules((rows) => [...rows, { scope, botMessageId: asked.botMessageId, pendingId: asked.pendingId, rule }]);
    });
    if (sent && scope === getChatDraftScope(runtimeKey)) {
      setCompletedQuestions({ scope, botMessageId: asked.botMessageId, questions: asked.questions, answers });
    }
    return sent;
  };

  const [expiredPendingId, setExpiredPendingId] = useState<string | null>(null);
  const activePendingId = activeQuestion?.pendingId;
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ["inbox"] });
    const timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["inbox"] }), 1200);
    return () => clearTimeout(timer);
  }, [activePendingId, pending, queryClient]);

  const questionExpired = Boolean(activeQuestion && activeQuestion.pendingId === expiredPendingId);
  const soleQuestion = activeQuestion && !questionExpired && activeQuestion.questions.length === 1 ? activeQuestion.questions[0]! : null;
  // Teks di kartu izin = tolak, lalu kirim sebagai pesan biasa (deny tanpa model, jadi arahan tidak boleh jadi catatan deny).
  // Teks tidak pernah masuk jawaban kartu; gagal di langkah mana pun = kembali ke composer chat asalnya.
  const [redirecting, setRedirecting] = useState(false);
  const denyThenSend = async (question: string, text: string) => {
    setRedirecting(true); // antrean lokal menunggu agar arahan ini jadi giliran berikutnya
    try {
      const sent =
        (await submitAnswers([{ question, selected: ["deny"], other_text: null }])) &&
        ((await send(text)) || getConversationRuntime(runtimeKey).messages.findLast((m) => m.role === "user")?.text === text.trim());
      if (!sent) setChatPrefill(text, { append: true, runtimeKey });
    } finally {
      setRedirecting(false);
    }
  };
  const answerTarget =
    soleQuestion && cardKind(soleQuestion) !== "plan" && soleQuestion.tool !== "request_secret"
      ? {
          placeholder: cardKind(soleQuestion) === "approval" ? "Tell Works what to do instead" : "Type your own answer",
          sendsMessage: cardKind(soleQuestion) === "approval",
          onAnswer: async (text: string) => {
            if (cardKind(soleQuestion) === "approval") return denyThenSend(soleQuestion.question, text);
            await submitAnswers([{ question: soleQuestion.question, selected: [], other_text: text.slice(0, 2000) }]);
          },
        }
      : null;

  const traceHostId = (botMessageId: string) =>
    messages.find((x) => x.id === botMessageId || x.renderKey === botMessageId)?.id ??
    messages.findLast((x) => x.role === "bot")?.id ??
    messages.at(-1)?.id;

  const stopTurn = () => {
    const asked = activeQuestion;
    if (asked) {
      setCancelledQuestion({ scope: getChatDraftScope(runtimeKey), botMessageId: asked.botMessageId, question: asked.questions[0]?.question ?? "" });
      void closeActiveQuestion();
    }
    markSteerStopped(conversationId);
    cancelStream();
  };

  const waitingForAnswer = Boolean(
    activeQuestion && activeQuestion.pendingId !== expiredPendingId && activeQuestion.questions.some((q) => cardKind(q) !== "plan"),
  );

  const [queued, setQueued] = useState<string[]>([]);
  useEffect(() => {
    if (pending || activeQuestion || redirecting || queued.length === 0) return;
    const [next, ...rest] = queued;
    setQueued(rest);
    void send(next!);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat giliran selesai atau antrean berubah
  }, [pending, queued, redirecting]);
  useEffect(() => setQueued([]), [runtimeKey]);

  const steerNotes = useSteerNotes(conversationId);
  const removeWaitingSteer = (note: { id: string }) => {
    if (conversationId) void removeSteer(conversationId, note.id).catch(() => undefined);
  };
  const editSteer = (note: { id: string; text: string }) => {
    if (!conversationId) return;
    void removeSteer(conversationId, note.id).then(
      (removed) => removed && setChatPrefill(note.text, { append: true, runtimeKey }),
      () => undefined,
    );
  };
  // Chat milik Bot: pesan susulan masuk antrean server (35.5b), bukan steer atau antrean lokal.
  const serverQueue = Boolean(queueBotId && conversationId);
  const steering = pending && Boolean(conversationId) && !incognito && !activeQuestion && !serverQueue;
  const queueOrSteer = (text: string) => {
    if (serverQueue && conversationId) {
      void botQueueApi.add(conversationId, text).then(
        () => queryClient.invalidateQueries({ queryKey: botQueueKey(conversationId) }),
        (error: unknown) => {
          setChatPrefill(text, { append: true, runtimeKey });
          notify.error(error instanceof ApiError && error.code === "queue_full" ? "The queue is full (10 messages)." : "The follow-up could not be queued.");
        },
      );
      return;
    }
    if (!steering || !conversationId) return setQueued((current) => [...current, text]);
    void sendSteer(conversationId, text).then(
      (accepted) => accepted || setQueued((current) => [...current, text]),
      () => setQueued((current) => [...current, text]),
    );
  };
  useEffect(() => {
    return subscribeSteerUnused((texts, targetConvId) => {
      if (targetConvId === null || targetConvId === conversationId) {
        setQueued((current) => [...current, ...texts]);
      }
    });
  }, [conversationId]);
  useEffect(() => {
    if (pending) clearSteer(conversationId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat giliran baru mulai
  }, [pending]);

  const liveTodos = useMemo(() => [...messages].reverse().find((message) => message.todos !== undefined)?.todos, [messages]);
  const railInset = railShown && railDocked ? SESSION_RAIL_INSET_PX : 0;
  const jumpToArtifactMessage = (messageId: string) => {
    closeFilePreview();
    window.requestAnimationFrame(() => highlightMessage(messageId));
  };
  const chaptersApi = useChaptersState(
    incognito ? null : conversationId,
    messages.map((m) => m.id),
    (id) => {
      const index = messages.findIndex((m) => m.id === id);
      const asker = messages[index - 1];
      return (asker?.role === "user" ? asker.text : messages[index]?.text ?? "").replace(/\s+/g, " ");
    },
  );
  const prevTocSignalRef = useRef(tocOpenSignal);
  useEffect(() => {
    if (tocOpenSignal !== prevTocSignalRef.current) {
      prevTocSignalRef.current = tocOpenSignal;
      chaptersApi.setTocOpen(true);
    }
  }, [tocOpenSignal, chaptersApi]);
  const hasChapters = chaptersApi.chapters.length > 0;
  useEffect(() => {
    onHasChaptersChange?.(hasChapters);
  }, [hasChapters, onHasChaptersChange]);

  const tocWide = areaWidth - railInset >= TOC_WIDE_MIN_PX;
  const goToChapter = (messageId: string) =>
    chatAreaRef.current
      ?.querySelector(`[data-chapter-id="${CSS.escape(messageId)}"]`)
      ?.scrollIntoView({ block: "start", behavior: shouldReduceMotion ? "auto" : "smooth" });
  const focusPaneComposer = () => focusActiveComposer(groupId);
  const reuploadFile = () => {
    closeFilePreview();
    focusPaneComposer();
  };

  const centerColumn = (
    <ChaptersProvider value={chaptersApi}>
      <div
        data-chat-page=""
        data-chat-pane={groupId}
        className="relative flex h-full min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden"
      >
        {activeConversation?.forked_from_id && (
          <div className="shrink-0 px-4 pt-2">
            <ChatForkOrigin conversation={activeConversation} />
          </div>
        )}
        {activeConversation?.archived && (
          <div className="shrink-0 px-4 pt-2">
            <ChatArchiveBanner conversation={activeConversation} />
          </div>
        )}
        {treeStale && treeRecoveryExhausted && conversationId && (
          <div
            className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-body"
            role="alert"
          >
            <span>Reload the branch before continuing the conversation.</span>
            <UnstyledButton
              type="button"
              className={buttonVariants({ variant: "secondary", size: 24, className: "min-h-10 px-3" })}
              disabled={treeBusy}
              onClick={() => void loadConversation(conversationId)}
            >
              Reload branch
            </UnstyledButton>
          </div>
        )}
        {tree && !pending && !activeQuestion && (turnInBackground || messages.at(-1)?.role === "user") && (
          <p className="border-b border-border px-4 py-2 text-body text-muted-foreground" role="status">
            {turnInBackground ? "This answer is still running in the background. You can send a message when it finishes." : "This branch has no saved answer yet. Edit the last message to continue."}
          </p>
        )}
        {greetingGhost && <LandingGreetingGhost box={greetingGhost} onDone={() => setGreetingGhost(null)} />}
        {openingConversation && <OpeningChatSkeleton />}
        {isLanding && !openingConversation && noticeKind === "offline" && <div className="pt-3"><ChatNotice kind="offline" /></div>}
        {isLanding && !openingConversation && (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <ChatLandingState
              runtimeKey={runtimeKey}
              groupId={groupId}
              tabId={tab.id}
              isActivePane={isActive}
              onConversationCreated={onConversationCreated}
              onMode={incognito ? undefined : runMode}
              onModel={runModel}
              onLearn={runLearn}
              onGoal={runGoal}
              onBackground={runBackground}
              onCompact={runCompact}
              onSideChat={() => openBtw()}
              pluginCommands={pluginCommands}
              onDraftChange={(value) => { if (value) setSlashHint(null); }}
              slashHint={slashHint}
              notice={folderTrust}
            />
          </div>
        )}
        {!isLanding && !openingConversation && (
          <>
            <ChapterToc wide={tocWide} onNavigate={goToChapter} />
            <div
              ref={scrollRef}
              data-page-scroll
              className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain pl-4 transition-[padding] duration-(--duration-base) ease-(--ease-standard) motion-reduce:transition-none sm:pl-6"
              style={{ paddingRight: "calc(var(--railpush) + 24px)" }}
              onScroll={handleScroll}
            >
              <div
                ref={contentRef}
                data-chat-column
                style={{ minHeight: turnMinHeight }}
                className="mx-auto max-w-(--chat-column-width) space-y-8 pt-4 pb-[calc(var(--dock-h,0px)+1rem)]"
              >
                {messages.map((m, index) => {
                  const next = messages[index + 1];
                  const chapter = m.role === "user" && next?.role === "bot" ? chaptersApi.byMessage.get(next.id) : chaptersApi.byMessage.get(m.id);
                  const showDivider = chapter && (m.role === "user" ? next?.role === "bot" : messages[index - 1]?.role !== "user");
                  return (
                    <Fragment key={m.renderKey ?? m.id}>
                      {showDivider ? <ChapterDivider chapter={chapter} /> : null}
                      <ChatMessageViewport
                        messageId={m.id}
                        virtualize={messages.length > VIRTUALIZE_AFTER}
                        active={Boolean(m.streaming || index >= messages.length - 2)}
                      >
                        {m.sideCard ? (
                          <FromSideChatCard card={m.sideCard} conversationId={incognito ? null : conversationId} />
                        ) : (
                          <ChatMessageItem
                            message={m}
                            runtimeKey={runtimeKey}
                            pending={pending}
                            lastRequestMessageId={lastRequest?.messageId}
                            reduceMotion={shouldReduceMotion}
                            onRetry={retry}
                            isLast={index === messages.length - 1}
                            turnNo={messages.slice(0, index).filter((x) => x.role === "user").length || undefined}
                            goalTurn={m.role === "user" && Boolean(messages[index + 1]?.goal)}
                            turnStartedAt={messages[index - 1]?.role === "user" ? messages[index - 1]!.createdAt : undefined}
                            onRepairDiagram={repairDiagram}
                            onSend={(text) => void send(text)}
                            onOpenPanel={(artifact) => openFilePreview({ kind: "artifact", artifact })}
                            onRespondToAction={(messageId, decisions) =>
                              respondToAction({ messageId, decisions })
                            }
                          />
                        )}
                      </ChatMessageViewport>
                      {settingNotes.has(m.id) ? (
                        <p data-setting-change="" className="mt-3 text-center text-footnote text-muted-foreground">
                          {settingNotes.get(m.id)}
                        </p>
                      ) : null}
                      {savedRules.filter((row) => row.scope === currentScope && traceHostId(row.botMessageId) === m.id).map((row) => (
                        <div key={row.pendingId} className="mt-3">
                          <RuleSavedRow rule={row.rule} onManage={() => void navigate({ to: "/settings", search: { section: "approvals" } })} />
                        </div>
                      ))}
                      {proposalsByMessage.get(m.id)?.map((proposal) => (
                        <div key={proposal.id} className="mt-3">
                          <BotProposalCard proposal={proposal} />
                        </div>
                      ))}
                      {activeQuestion?.botMessageId === m.id ? (
                        <div className="mt-3" data-question-host="">
                          {activeQuestion.questions[0]?.tool === "request_secret" ? (
                            <SecretCard
                              key={activeQuestion.pendingId}
                              autoFocus={isActive}
                              pendingId={activeQuestion.pendingId}
                              question={activeQuestion.questions[0]}
                              disabled={pending}
                              failed={activeQuestion.sendFailed}
                              failedCode={activeQuestion.failedCode}
                              retryLabel={activeQuestion.failedAnswers?.[0]?.selected[0]}
                              onResolve={(label) => submitAnswers([{ question: activeQuestion.questions[0]!.question, selected: [label] }])}
                              onClose={() => void closeActiveQuestion()}
                            />
                          ) : (
                            <QuestionCard
                              key={activeQuestion.pendingId}
                              pendingId={activeQuestion.pendingId}
                              failedRule={activeQuestion.failedRule}
                              questions={activeQuestion.questions}
                              disabled={pending}
                              composerAnswers={answerTarget !== null}
                              failed={activeQuestion.sendFailed}
                              failedCode={activeQuestion.failedCode}
                              retryAnswers={activeQuestion.failedAnswers}
                              onOther={focusPaneComposer}
                              onSubmit={submitAnswers}
                              onClose={() => void closeActiveQuestion()}
                              onExpired={() => {
                                setExpiredPendingId(activeQuestion.pendingId);
                                void settleExpiredQuestion(activeQuestion.pendingId, runtimeKey).then(() => queryClient.invalidateQueries({ queryKey: ["inbox"] }));
                              }}
                            />
                          )}
                        </div>
                      ) : null}
                      {cancelledQuestion?.scope === currentScope && traceHostId(cancelledQuestion.botMessageId) === m.id ? (
                        <div className="mt-3">
                          <QuestionCancelled question={cancelledQuestion.question} />
                        </div>
                      ) : null}
                      {completedQuestions?.scope === currentScope && traceHostId(completedQuestions.botMessageId) === m.id && !(completedQuestions.questions[0] && cardKind(completedQuestions.questions[0]) === "approval") && completedQuestions.questions[0]?.tool !== "request_secret" ? (
                        <div className="mt-3">
                          <QuestionAnswered questions={completedQuestions.questions} answers={completedQuestions.answers} />
                        </div>
                      ) : null}
                    </Fragment>
                  );
                })}
                {unanchoredProposals.map((proposal) => (
                  <BotProposalCard key={proposal.id} proposal={proposal} />
                ))}
                {botProposals.interviewBotId && !pending ? <SkipInterviewButton botId={botProposals.interviewBotId} /> : null}
                {steerNotes.map((note) => (
                  <SteerNote key={note.id} text={note.text} state={note.state} />
                ))}
                <ActivityRunStatus
                  message={questionExpired ? undefined : messages.findLast((m) => m.role === "bot" && m.streaming)}
                  waiting={Boolean(activeQuestion) && !questionExpired}
                />
              </div>
            </div>
            <FeatureBoundary label="explain">
              <ChatExplainMarkers
                messages={messages}
                contentRef={contentRef}
                underline={marginExplain}
                margin={marginCardsAllowed({
                  enabled: marginExplain,
                  railOpen: railShown,
                  previewOpen: Boolean(previewFile),
                  areaWidth,
                  chatCount: visiblePanes > 1 && !isFilled ? visiblePanes : visibleChatCount(),
                })}
              />
            </FeatureBoundary>
            <FeatureBoundary label="message rail">
              <ChatMessageRail key={conversationId ?? runtimeKey} messages={messages} scrollRef={scrollRef} />
            </FeatureBoundary>
            <div ref={dockRef} data-chat-dock="" className="absolute inset-x-0 bottom-0 transition-[padding] duration-(--duration-base) ease-(--ease-standard) motion-reduce:transition-none" style={{ paddingRight: "var(--railpush)" }}>
              <ChatDock
                notice={
                  <ChatNotice
                    kind={noticeKind}
                    contextPercent={contextRatio === null ? null : Math.min(100, Math.round(contextRatio * 100))}
                    onCompact={runCompact}
                    onRaiseLimit={() => void navigate({ to: "/settings", search: { section: "usage" } })}
                  />
                }
                showJump={!atBottom && !activeQuestion}
                onJump={() => scrollToBottom()}
                steerStrip={<ChatSteerStrip notes={steerNotes} onEdit={editSteer} onRemove={removeWaitingSteer} />}
                queued={queued}
                onDequeue={(index) => setQueued((current) => current.filter((_, position) => position !== index))}
                hint={
                  waitingForAnswer ? (
                    <DockHint icon={ArrowUp} text="Works is waiting for your answer" />
                  ) : slashHint ? (
                    <DockHint icon={Info} text={slashHint} />
                  ) : undefined
                }
                onHintClick={
                  waitingForAnswer
                    ? () => chatAreaRef.current?.querySelector("[data-question-host]")?.scrollIntoView({ block: "nearest", behavior: "smooth" })
                    : undefined
                }
                styleBar={
                  <StyleDashboard
                    conversationId={incognito ? null : conversationId}
                    onOpenSettings={() => void navigate({ to: "/settings", search: { section: "chat" } })}
                  />
                }
              >
                {!incognito ? <ChatBrowserBanner conversationId={conversationId} pending={pending} onStopped={stopTurn} /> : null}
                {serverQueue && conversationId ? <BotQueuePanel conversationId={conversationId} botId={queueBotId!} busy={pending} /> : null}
                {!incognito ? <ChatGoalBar conversationId={conversationId} streaming={pending} onContinue={send} /> : null}
                {!incognito ? <ChatTodoProgress conversationId={conversationId} live={liveTodos} /> : null}
                {!incognito ? <SideQueueBubbles conversationId={conversationId} onDelivered={() => conversationId && void refreshActiveConversationMessages(conversationId)} /> : null}
                {busyError ? (
                  <div
                    role="alert"
                    data-conversation-busy=""
                    className="mb-1 flex items-center gap-2 rounded-xl border-[0.5px] border-border bg-surface px-3 py-2 text-footnote text-destructive-text"
                  >
                    <span className="min-w-0 flex-1">{busyError}</span>
                    <UnstyledButton
                      type="button"
                      className={buttonVariants({ variant: "plain", size: 24 })}
                      onClick={clearBusyError}
                    >
                      Dismiss
                    </UnstyledButton>
                  </div>
                ) : null}
                {folderTrust}
                <ChatComposer
                  runtimeKey={runtimeKey}
                  isActivePane={isActive}
                  initialDraft={draft}
                  // 38.2r: antrean lokal hanya ada di browser, jadi ditahan di sini; syarat lain ditegakkan server.
                  suggestFor={!incognito && !activeQuestion && queued.length === 0 ? conversationId : null}
                  placeholder={activeQuestion && answerTarget === null && waitingForAnswer ? "Reply to Works…" : undefined}
                  streaming={pending || (Boolean(activeQuestion) && answerTarget === null)}
                  answerTarget={answerTarget}
                  onQueue={queueOrSteer}
                  steering={steering}
                  canStop={chatStreaming || (Boolean(activeQuestion) && answerTarget === null)}
                  onStop={stopTurn}
                  attachments={attachments}
                  prefill={prefill}
                  onSend={send}
                  onSideChat={() => openBtw()}
                  onCompact={runCompact}
                  onDraftChange={(value) => { if (value) setSlashHint(null); }}
                  onModel={runModel}
                  modelConversationId={incognito ? undefined : conversationId}
                  modeConversationId={incognito ? undefined : conversationId}
                  onLearn={runLearn}
                  onGoal={runGoal}
                  onBackground={runBackground}
                  onMode={incognito ? undefined : runMode}
                  pluginCommands={pluginCommands}
                />
              </ChatDock>
            </div>
          </>
        )}
      </div>
    </ChaptersProvider>
  );

  return (
    <ChatDropZone runtimeKey={runtimeKey} className="relative flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-chat-bg">
      {isActive ? <SetupBanner /> : null}
      {isActive ? <SecretKeyBanner /> : null}
      <div className="relative z-(--z-raised) flex min-h-0 flex-1 overflow-hidden">
        <div className="min-h-0 min-w-0 flex-1">
          <div
            ref={chatAreaRef}
            data-chat-area=""
            data-chat-canvas=""
            style={{ "--insw": `${railInset}px`, "--railpush": railInset > 0 ? SESSION_RAIL_PUSH_CSS : "0px" } as CSSProperties}
            className="relative h-full min-h-0 w-full min-w-0 bg-chat-bg"
          >
            {centerColumn}
            {!inspectorOff && (
              <SessionRail open={railShown} docked={railDocked} onDismiss={handleToggleRail} resetKey={conversationId}>
                <EnvironmentCard conversationId={incognito ? null : conversationId} pending={pending} />
                <ContextCard conversationId={incognito ? null : conversationId} pending={pending} onCompact={() => void runCompact()} />
                <BrowserActivityCard conversationId={incognito ? null : conversationId} pending={pending} />
                <ConnectorsCard />
                <ChatFileChanges variant="card" conversationId={incognito ? null : conversationId} pending={pending} entries={artifactEntries} />
                <BackgroundTasksCard conversationId={incognito ? null : conversationId} pending={pending} />
                <FilesCard
                  conversationId={incognito ? null : conversationId}
                  pending={pending}
                  messages={messages}
                  entries={artifactEntries}
                  onOpenArtifact={(id) => {
                    const entry = artifactEntries.find((e) => e.id === id);
                    if (entry) {
                      openFilePreview({
                        kind: "artifact",
                        artifact: entry.artifact,
                        id: entry.id,
                        messageId: entry.messageId,
                      });
                    }
                  }}
                  onJumpToMessage={jumpToArtifactMessage}
                />
                <SourcesCard messages={messages} />
                <SubagentsCard conversationId={incognito ? null : conversationId} pending={pending} />
              </SessionRail>
            )}
          </div>
        </div>
        {isActive && previewFile && (
          <ChatFilePreviewPanel
            file={previewFile}
            runtimeKey={runtimeKey}
            onClose={closeFilePreview}
            onReupload={reuploadFile}
            onSend={handlePreviewSend}
          />
        )}
      </div>
    </ChatDropZone>
  );
}

/** Aksi bilah atas (`⋯` menu percakapan & `◫` rail inspektur) per pane chat (34.17e). */
export function ChatPaneToolbarActions({
  tab,
  railOpen,
  hasChapters = false,
  onToggleRail,
  onOpenRail,
  onOpenChapters,
}: {
  tab: WorkspaceTab;
  railOpen: boolean;
  hasChapters?: boolean;
  onToggleRail: () => void;
  onOpenRail: () => void;
  onOpenChapters: () => void;
}) {
  const runtimeKey = paneRuntimeKey(tab);
  const runtime = useConversationRuntime(runtimeKey);
  const workspaceActions = useWorkspaceActions();
  const queryClient = useQueryClient();

  const messages = useMemo(() => runtime.messages.filter((m) => !(m.role === "user" && m.stages?.includes("steer"))), [runtime.messages]);
  const isLanding = messages.length === 0 && !runtime.pending;
  const inspectorOff = isLanding && !runtime.opening;
  const showChatControls = !isLanding || runtime.opening || runtime.incognito;
  if (!showChatControls) return null;

  const conversationId = runtime.conversationId;
  const activeConversation = runtime.conversation;
  const incognito = runtime.incognito;
  const pending = runtime.pending || runtime.treeBusy || runtime.treeStale;
  const canForkLast = Boolean(runtime.tree) && !incognito && !pending && !runtime.treeBusy && !runtime.treeStale && !runtime.activeQuestion && messages.length > 0;

  const runMode = async (next: WorkMode): Promise<void> => {
    try {
      if (incognito) {
        notify.error("Could not change the mode.");
        return;
      }
      if (conversationId) await workModeApi.set(conversationId, next);
      else await workModeApi.setLastMode(next);
      await queryClient.invalidateQueries({ queryKey: ["work-mode"] });
    } catch (error) {
      notify.error("Could not change the mode.", { cause: error });
    }
  };
  const runGoal = async (text: string): Promise<void> => {
    if (incognito || !conversationId) {
      notify.error("Send a first message, then set the goal.");
      return;
    }
    try {
      await goalApi.set(conversationId, text);
      await queryClient.invalidateQueries({ queryKey: ["goal", conversationId] });
    } catch (error) {
      notify.error(error instanceof Error && error.message ? error.message : "No goal here. Type /goal followed by what you want finished.", { cause: error });
    }
  };
  const runCompact = async (): Promise<void> => {
    if (pending || runtime.activeQuestion || incognito || !conversationId) return;
    try {
      const result = await compactConversation(conversationId);
      if (!result.compacted) {
        if (result.reason === "summary_rejected") notify.error("The summary was not saved because it left out a decision. Nothing changed; try again.");
        else if (result.reason === "summary_disabled") notify.error("Conversation summaries are turned off.");
      }
    } catch (error) {
      notify.error("Could not shorten this conversation's history.", { cause: error });
    }
  };
  const moveToBackground = async (): Promise<void> => {
    if (!(await moveTurnToBackground(runtimeKey))) return;
    void queryClient.invalidateQueries({ queryKey: ["background"] });
    notify.undo("Moved to background", {
      label: "View task",
      onClick: () => {
        onOpenRail();
        writeRailOpen(true);
      },
    });
  };
  const exportConversation = async (format: ConversationExportFormat): Promise<void> => {
    if (!activeConversation) return;
    try {
      const rows = await listMessages(activeConversation.id);
      if (rows.length > 0) downloadExport(buildConversationExport(activeConversation.title || "New chat", rows, format));
    } catch (error) {
      notify.error("Could not export the conversation. Try again.", { cause: error });
    }
  };
  const openBtw = async () => {
    if (!conversationId || incognito) return;
    const anchor = [...messages].reverse().find((message) => message.role === "bot" && !message.streaming && !message.error && message.text.trim())?.id;
    if (!anchor) {
      notify.error("Send a message first so there is an answer to discuss.");
      return;
    }
    const message = openSideChatMessage(await openSideChatTab(conversationId, workspaceActions.openTab, { anchorMessageId: anchor }));
    if (message) notify.error(message);
  };

  return (
    <ChatToolbarActions
      conversationId={incognito ? null : (activeConversation?.id ?? null)}
      railOpen={railOpen && !inspectorOff}
      onToggleRail={inspectorOff ? undefined : onToggleRail}
      running={runtime.pending}
      menu={
        <ConversationMenu
          conversation={incognito || !activeConversation ? null : activeConversation}
          onBackgroundTasks={inspectorOff ? undefined : onOpenRail}
          onPlan={() => void runMode("plan")}
          onSetGoal={(text) => void runGoal(text.slice(0, 1000))}
          onRename={(title) => activeConversation && void renameConversationTitle(activeConversation.id, title)}
          onArchive={() => activeConversation && void archiveConversation(activeConversation, true)}
          onFork={canForkLast ? () => void forkConversationAt(messages[messages.length - 1]!.id, runtimeKey) : undefined}
          onSideChat={conversationId && !incognito ? () => void openBtw() : undefined}
          incognito={incognito}
          onChapters={incognito ? undefined : onOpenChapters}
          hasChapters={hasChapters}
          onIncognito={() => toggleIncognito(!incognito, runtimeKey)}
          onCompact={conversationId && !incognito ? () => void runCompact() : undefined}
          onRunInBackground={runtime.pending && conversationId && !incognito ? () => void moveToBackground() : undefined}
          onExport={incognito || !activeConversation ? undefined : exportConversation}
        />
      }
    />
  );
}
