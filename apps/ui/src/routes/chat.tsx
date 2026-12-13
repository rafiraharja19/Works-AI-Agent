import { RouteError } from "@/components/route-pages";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { Fragment, type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Info } from "lucide-react";
import { DockHint } from "@/components/dock-hint";
import { useWorksChat } from "@/lib/use-works-chat";
import { ChatMessageViewport, VIRTUALIZE_AFTER } from "@/components/chat-message-viewport";
import { ChatMessageItem } from "@/components/chat-message-item";
import { ChatComposer } from "@/components/chat-composer";
import { ChatExplainMarkers } from "@/components/chat-explain-markers";
import { marginCardsAllowed, useMarginExplain, visibleChatCount } from "@/lib/margin-explain";
import { FeatureBoundary } from "@/components/feature-boundary";
import { BackgroundTasksCard } from "@/components/inspector/background-tasks-card";
import { BrowserActivityCard } from "@/components/inspector/browser-activity-card";
import { ChatBrowserBanner } from "@/components/chat-browser-banner";
import { SourcesCard } from "@/components/inspector/sources-card";
import { useSourceFocus } from "@/lib/source-highlight";
import { SubagentsCard } from "@/components/inspector/subagents-card";
import { ChapterDivider, ChapterToc, ChaptersProvider, TOC_WIDE_MIN_PX, useChaptersState } from "@/components/chat-chapters";
import { ConversationMenu } from "@/components/conversation-menu";
import { settleTurnMinHeight, shouldDropTurnSpacer } from "@/lib/turn-spacer";
import { ChatDock } from "@/components/chat-dock";
import { StyleDashboard } from "@/components/style-dashboard";
import { ChatNotice } from "@/components/chat-notice";
import { budgetApi, type CardRule } from "@/lib/settings-api";
import { RuleSavedRow } from "@/components/question-card/rule-panel";
import { pickNotice, useOffline } from "@/lib/chat-notice";
import { useHealth } from "@/components/settings/diagnostics-section";
import { OpeningChatSkeleton } from "@/components/chat-skeletons";
import { contextApi } from "@/lib/context-usage";
import { ConnectorsCard } from "@/components/inspector/connectors-card";
import { ContextCard } from "@/components/inspector/context-card";
import { EnvironmentCard } from "@/components/inspector/environment-card";
import { SESSION_RAIL_INSET_PX, SESSION_RAIL_PUSH_CSS, SessionRail, railNeedsAutoClose, readRailOpen, writeRailOpen } from "@/components/inspector/session-rail";
import { ChatModeBadge, ChatToolbarActions } from "@/components/chat-toolbar-actions";
import { SideChatPanel, useSideChatLifecycle } from "@/components/chat-side-chat";
import { SideChatLayout } from "@/components/side-chat-layout";
import { SideChatLayoutMenu } from "@/components/side-chat-layout-menu";
import { sideChatsReady, useSideChat } from "@/lib/side-chat/store";
import { useOpenSideChat } from "@/hooks/use-open-side-chat";
import { notify } from "@/lib/notify";
import { buildConversationExport, downloadExport, type ConversationExportFormat } from "@/lib/chat-export";
import { getConversation, listMessages } from "@/lib/conversations";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pluginCommandsApi } from "@/lib/plugin-commands-api";
import { compactConversation } from "@/lib/compact-command";
import { learnFromSource } from "@/lib/learn-command";
import { ChatTodoProgress } from "@/components/chat-todo-progress";
import { ChatGoalBar } from "@/components/chat-goal-bar";
import { workModeApi, type WorkMode } from "@/lib/work-mode";
import { backgroundApi } from "@/lib/bg-command";
import { goalApi, type GoalCommand } from "@/lib/goal-command";
import { getConversationModel, resolveModelArg, setConversationModel } from "@/lib/model-command";
import { ChatRunStatus } from "@/components/activity/chat-run-status";
import { ChatFileChanges } from "@/components/chat-file-changes";
import { ChatDropZone } from "@/components/chat-dropzone";
import { prefersReducedMotion } from "@/lib/appearance";
import { ChatLandingState, LandingGreetingGhost, landingSnapshot } from "@/components/chat-landing-state";
import { SetupBanner } from "@/components/setup-banner";
import { ChatArchiveDialog, ChatArchiveBanner } from "@/components/chat-archive-dialog";
import { ChatForkOrigin } from "@/components/chat-fork-origin";
import { FilesCard } from "@/components/inspector/files-card";
import { ChatFilePreviewPanel } from "@/components/chat-file-preview-panel";
import { closeFilePreview, openFilePreview, useFilePreview, type ArtifactEntry } from "@/lib/file-preview";
import { isInlineArtifact } from "@/components/chat-artifact-block";
import { QuestionAnswered, QuestionCancelled, QuestionCard } from "@/components/question-card/question-card";
import { cardKind } from "@/components/question-card/card-utils";
import { SecretCard } from "@/components/secret-card/secret-card";
import type { AskUserQuestionAnswerInput, AskUserQuestionItem } from "@/lib/chat-sse";
import { NOTIFICATION_FOCUS_EVENT } from "@/lib/chat-notifications";
import { highlightMessage } from "@/lib/highlight-message";
import {
  abortDetachedRuns,
  startNewConversation,
  startConversationStatusSync,
  useChatStore,
  getChatDraftScope,
  loadConversation,
  archiveConversation,
  forkConversationAt,
  renameConversationTitle,
  setChatPrefill,
  toggleIncognito,
  moveTurnToBackground,
  settleExpiredQuestion,
} from "@/lib/chat-store";
import { useAppCommandEvent } from "@/lib/desktop-commands";
import { useShortcut } from "@/hooks/use-shortcut";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { animate, useReducedMotion } from "framer-motion";
import { TWEEN_BASE } from "@/lib/motion";
import { UnstyledButton } from "@/components/ui/unstyled";
import { buttonVariants } from "@/components/ui/button";
import { ChatSteerStrip } from "@/components/chat-steer-strip";
import { SteerNote } from "@/components/activity/steer-note";
import { clearSteer, markSteerStopped, onSteerUnused, removeSteer, sendSteer, useSteerNotes } from "@/lib/steer-store";
import {
  WorkspaceLayoutTrigger,
  WorkspacePresetBar,
  WorkspaceSplitView,
  WorkspaceTabViewport,
  useWorkspaceActions,
} from "@/components/workspace";
import { countVisiblePanes, getActiveTab, useWorkspaceLayout } from "@/lib/workspace";

const CHAT_CONTENT_WIDTH = "48rem";

type ViewportMode = "mobile" | "medium" | "wide";

/**
 * Sidebar aplikasi (w-70 = 280 px, menempel mulai 900 px) mengambil ruang dari halaman chat, jadi breakpoint dihitung dari lebar
 * AREA chat (jendela dikurangi sidebar), bukan lebar jendela. Di bawah 900 px sidebar berupa overlay dan chat memakai seluruh lebar.
 */
const APP_SIDEBAR_PX = 280;
// Sidebar yang dilipat pengguna (toggle di toolbar) tidak mengambil ruang, jadi breakpoint ikut bergeser.
const wideQuery = (sidebarPx: number) => `(min-width: ${1280 + sidebarPx}px)`;
const mediumQuery = (sidebarPx: number) => `(min-width: ${768 + sidebarPx}px)`;
// 5.8b (mockup 5.8a): jendela ≥ 1280 → rail melayang menyisihkan ruang (padding); di bawahnya rail menjadi panel overlay tanpa menggeser kolom.
const RAIL_DOCK_QUERY = `(min-width: ${1280}px)`;

export function getViewportMode(sidebarPx: number = APP_SIDEBAR_PX): ViewportMode {
  if (typeof window === "undefined") return "mobile";
  if (window.matchMedia(wideQuery(sidebarPx)).matches) return "wide";
  if (window.matchMedia(mediumQuery(sidebarPx)).matches) return "medium";
  return "mobile";
}

export const Route = createFileRoute("/chat")({
  errorComponent: RouteError,
  // q = pesan awal; c = buka percakapan itu (tautan dari Inbox, notifikasi, dan riwayat tugas)
  validateSearch: (search: Record<string, unknown>): { q?: string; c?: string } => ({
    q: typeof search.q === "string" ? search.q : undefined,
    c: typeof search.c === "string" && search.c ? search.c : undefined,
  }),
  component: BotPage,
});

function BotPage() {
  const shouldReduceMotion = useReducedMotion();
  const workspaceLayout = useWorkspaceLayout();
  const workspaceActions = useWorkspaceActions();
  const activeWorkspaceTab = getActiveTab(workspaceLayout);
  const isChatTab = activeWorkspaceTab?.kind === "chat";
  const visiblePanes = countVisiblePanes(workspaceLayout);
  const isMultiPane = visiblePanes > 1;
  const { activeConversation, tree, treeStale, treeRecoveryExhausted, treeBusy, incognito } =
    useChatStore();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [completedQuestions, setCompletedQuestions] = useState<{
    scope: string;
    botMessageId: string;
    questions: AskUserQuestionItem[];
    answers: AskUserQuestionAnswerInput[];
  } | null>(null);
  // Giliran dihentikan saat kartu terbuka: kartu menciut menjadi baris "Cancelled · <pertanyaan>".
  const [cancelledQuestion, setCancelledQuestion] = useState<{ scope: string; botMessageId: string; question: string } | null>(null);
  // Baris "Rule saved" (26.4): server tidak menyimpan keterangan aturan di riwayat, jadi hanya bertahan selama layar ini hidup.
  const [savedRules, setSavedRules] = useState<{ scope: string; botMessageId: string; pendingId: string; rule: CardRule }[]>([]);
  const search = useSearch({ from: "/chat" });
  const navigate = useNavigate({ from: "/chat" });
  const {
    messages: allMessages,
    pending,
    send,
    retry,
    repairDiagram,
    attachments,
    prefill,
    lastRequest,
    conversationId,
    respondToAction,
    activeQuestion,
    chatStreaming,
    openingConversation,
    respondToAskUserQuestion,
    closeActiveQuestion,
    cancelStream,
    userName,
  } = useWorksChat();
  // 14c-6: baris pesan user bertanda steer tampil lewat item aktivitas di tengah giliran, bukan sebagai gelembung sendiri.
  const messages = useMemo(() => allMessages.filter((m) => !(m.role === "user" && m.stages?.includes("steer"))), [allMessages]);
  const handlePreviewSend = useCallback((text: string) => {
    void send(text);
  }, [send]);
  const sideChat = useOpenSideChat(conversationId, incognito);
  const sideChatState = useSideChat();
  useSideChatLifecycle(incognito ? null : conversationId);
  const queryClient = useQueryClient();
  // Offline = peramban tanpa jaringan atau /health backend gagal (L6.2); polling 5 dtk dibagi dengan Settings > Diagnostics.
  const health = useHealth();
  const offline = useOffline() || health.isError;
  const contextUsage = useQuery({ queryKey: ["context", conversationId], queryFn: () => contextApi.get(conversationId as string), enabled: Boolean(conversationId) && !incognito, staleTime: 30_000, retry: false }).data;
  const contextRatio = contextUsage?.limit_tokens ? contextUsage.used_tokens / contextUsage.limit_tokens : null;
  const reconnecting = messages.some((m) => m.role === "bot" && m.streaming && m.reconnecting);
  // Menunggu jawaban pengguna bukan stream yang bisa putus: offline tetap tampil.
  const budgetStatus = useQuery({ queryKey: ["budget", "status"], queryFn: budgetApi.status, staleTime: 30_000, refetchInterval: 60_000, retry: false }).data;
  const noticeKind = pickNotice({ offline, reconnecting, turnActive: chatStreaming && !activeQuestion, budgetOver: budgetStatus?.state === "over", contextRatio });
  // Giliran yang dipindah ke latar (5.7c): kueri sama dengan kartu Background tasks (cache bersama).
  const turnInBackground = useQuery({
    queryKey: ["background", conversationId],
    queryFn: () => backgroundApi.list(),
    enabled: Boolean(conversationId) && !incognito,
    refetchInterval: (query) => (query.state.data?.some((run) => run.status === "running") ? 4000 : false),
    select: (runs) => runs.some((run) => run.status === "running" && run.conversation_id === conversationId && run.source_conversation_id === conversationId),
  }).data === true;
  const pluginCommands = useQuery({ queryKey: ["plugin-commands"], queryFn: pluginCommandsApi.list, staleTime: 60_000, retry: false }).data;
  // `/compact [fokus]` (15.3-c) dijalankan sebagai perintah, bukan dikirim sebagai pesan.
  // `/model [nama]` (15.3-d): tanpa nama menampilkan pilihan; dengan nama mengganti model percakapan ini (`auto` = otomatis).
  // Umpan balik perintah slash lewat DockHint (14b-L L6.5), bukan toast; hilang begitu pengguna mengetik lagi.
  const [slashHint, setSlashHint] = useState<string | null>(null);
  const runModel = async (arg?: string): Promise<void> => {
    if (!arg) {
      setSlashHint("Type a model name after /model");
      return;
    }
    if (incognito || !conversationId) {
      notify.error("Send a message first. Choosing a model works on a saved conversation, not on incognito chats.");
      return;
    }
    try {
      const state = await getConversationModel(conversationId);
      const choice = resolveModelArg(arg, state.available);
      if (choice.kind === "unknown") {
        notify.error("That model is not available. Type /model to see the list.");
        return;
      }
      const next = choice.kind === "auto" ? null : choice.id;
      if (next === state.model) return;
      await setConversationModel(conversationId, next);
    } catch (error) {
      notify.error("Could not change the model.", { cause: error });
    }
  };
  // `/plan`, `/manual`, `/auto` (18.6): mengganti mode pengerjaan; tanpa percakapan tersimpan mengatur mode untuk percakapan berikutnya.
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
  // `/learn <folder|URL>` (15.4-d): hanya mengusulkan skill ke antrean persetujuan; tidak mengirim pesan ke percakapan.
  const runLearn = async (source?: string): Promise<void> => {
    if (!source) {
      setSlashHint("Type a folder or URL after /learn");
      return;
    }
    try {
      await learnFromSource(source);
    } catch (error) {
      notify.error(error instanceof Error && error.message ? error.message : "Could not learn from that source.", { cause: error });
    }
  };
  // `/goal [tujuan|clear]` (15.5-b): tujuan tersimpan per percakapan; ChatGoalBar yang menggerakkan giliran lanjutan.
  const runGoal = async (command: GoalCommand): Promise<void> => {
    if (command.kind === "status") {
      setSlashHint("Type a goal after /goal");
      return;
    }
    if (incognito || !conversationId) {
      notify.error("Send a first message, then set the goal.");
      return;
    }
    try {
      if (command.kind === "set") {
        await goalApi.set(conversationId, command.text);
      } else if (command.kind === "clear") {
        await goalApi.clear(conversationId);
      }
      await queryClient.invalidateQueries({ queryKey: ["goal", conversationId] });
    } catch (error) {
      notify.error(error instanceof Error && error.message ? error.message : "No goal here. Type /goal followed by what you want finished.", { cause: error });
    }
  };
  // `/bg <tugas>` (15.5-f): sesi agent di percakapan baru; hasilnya lewat notifikasi dan Inbox, chat ini tidak terganggu.
  const runBackground = async (instruction?: string): Promise<void> => {
    if (!instruction) {
      setSlashHint("Type a task after /bg");
      return;
    }
    try {
      await backgroundApi.start(instruction, incognito ? null : conversationId);
      await queryClient.invalidateQueries({ queryKey: ["inbox"] });
    } catch (error) {
      notify.error(error instanceof Error && error.message ? error.message : "Could not start the background task.", { cause: error });
    }
  };
  const moveToBackground = async (): Promise<void> => {
    if (!(await moveTurnToBackground())) return;
    void queryClient.invalidateQueries({ queryKey: ["background"] });
    notify.undo("Moved to background", {
      label: "View task",
      onClick: () => {
        setRailOpen(true);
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
  const runCompact = async (focus?: string): Promise<void> => {
    if (pending || activeQuestion) {
      setSlashHint("Wait for this answer to finish before compacting");
      return;
    }
    if (incognito || !conversationId) {
      notify.error("Send a message first. Compaction works on a saved conversation, not on incognito chats.");
      return;
    }
    try {
      const result = await compactConversation(conversationId, focus);
      if (!result.compacted) {
        if (result.reason === "summary_rejected") notify.error("The summary was not saved because it left out a decision. Nothing changed; try again.");
        else if (result.reason === "summary_disabled") notify.error("Conversation summaries are turned off.");
      }
    } catch (error) {
      notify.error("Could not shorten this conversation's history.", { cause: error });
    }
  };
  const latestAnswerId = () => [...messages].reverse().find((message) => message.role === "bot" && !message.streaming && !message.error && message.text.trim())?.id;
  const openBtw = async (anchorMessageId?: string, fresh = false) => {
    await sideChatsReady();
    // Panel yang sudah punya tab cukup dibuka; konteks tab baru = jawaban final terakhir saat dibuka (dibekukan).
    const anchor = anchorMessageId ?? latestAnswerId();
    const opened = anchor ? (fresh ? sideChat.openNew(anchor) : sideChat.open(anchor)) : false;
    if (!opened) notify.error(anchor ? `Up to ${8} side chats per conversation` : "Send a message first so there is an answer to discuss.");
  };
  // Banner arsip harus menerima perubahan lintas tab meskipun sidebar ditutup.
  // Store berbagi satu kanal melalui refcount dengan sidebar yang sedang terbuka.
  useEffect(() => startConversationStatusSync(), []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const contentRef = useRef<HTMLDivElement>(null);
  // Ruang kosong secukupnya di bawah giliran aktif supaya pesan user BISA diselaraskan ke atas layar walau jawaban masih pendek.
  const [turnMinHeight, setTurnMinHeight] = useState<number | undefined>(undefined);
  const prevMessageCountRef = useRef(0);
  const prevFirstMessageIdRef = useRef<string | null>(null);
  const lastUserMessageIdRef = useRef<string | null>(null);
  const [railDocked, setRailDocked] = useState(() => window.matchMedia(RAIL_DOCK_QUERY).matches);
  const branchScope = tree
    ? `${tree.conversationId}:${tree.activeLeafId ?? "root"}`
    : conversationId;
  useEffect(() => {
    closeFilePreview();
    setCompletedQuestions(null);
    setCancelledQuestion(null);
  }, [branchScope]);
  const [railOpen, setRailOpen] = useState(readRailOpen);
  const [railAutoClosed, setRailAutoClosed] = useState(false);
  const [areaWidth, setAreaWidth] = useState(0);
  const chatAreaRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  // Dock mengambang: transkrip menyisakan ruang setinggi dock lewat --dock-h pada halaman chat.
  useEffect(() => {
    const dock = dockRef.current;
    const page = dock?.closest<HTMLElement>("[data-chat-page]");
    if (!dock || !page) return;
    const observer = new ResizeObserver(() => page.style.setProperty("--dock-h", `${dock.offsetHeight}px`));
    observer.observe(dock);
    return () => observer.disconnect();
  });
  const railWanted = railOpen && !railAutoClosed;
  const toggleRail = () => {
    // Rail tertutup otomatis: toggle membukanya lagi (pilihan tersimpan sudah "buka").
    if (railAutoClosed) {
      setRailAutoClosed(false);
      return;
    }
    writeRailOpen(!railOpen);
    setRailOpen(!railOpen);
  };
  // Klik sitasi (7.10): buka rail bila tertutup; SourcesCard menangani kartu dan gulir.
  const citeSeq = useSourceFocus()?.seq;
  const seenCiteSeq = useRef(citeSeq);
  useEffect(() => {
    if (citeSeq === seenCiteSeq.current) return;
    seenCiteSeq.current = citeSeq;
    setRailAutoClosed(false);
    setRailOpen(true);
    writeRailOpen(true);
  }, [citeSeq]);
  const previewFile = useFilePreview();
  const marginExplain = useMarginExplain();
  // Stream percakapan yang ditinggalkan hanya dilanjutkan selama pengguna masih di /bot.
  useEffect(() => abortDetachedRuns, []);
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
    // Artifact yang isInlineArtifact()-nya true sudah tampil penuh di kolom chat.
    // Sisanya (web-app display_hint "panel" / tipe non-inline) otomatis dibuka di modal tengah (25c.4, T5).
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
  }, [messages, artifactEntries, conversationId, previewFile]);
  const isLanding = messages.length === 0 && !chatStreaming ;
  // New Chat (landing): seluruh inspector (rail, kartu, toggle, menu Background tasks) mati; hidup lagi setelah pesan pertama.
  const inspectorOff = isLanding && !openingConversation;
  const railShown = railWanted && !inspectorOff;
  // Landing -> percakapan (L4.1): composer turun dari posisi tengah, sapaan memudar; reduced motion tanpa animasi.
  const wasLandingRef = useRef(isLanding);
  const [greetingGhost, setGreetingGhost] = useState<typeof landingSnapshot.greeting>(null);
  useLayoutEffect(() => {
    const was = wasLandingRef.current;
    wasLandingRef.current = isLanding;
    if (!was || isLanding || shouldReduceMotion || prefersReducedMotion()) return;
    const composer = document.querySelector<HTMLElement>("[data-chat-area] [data-chat-composer]");
    const delta = landingSnapshot.composerTop - (composer?.getBoundingClientRect().top ?? 0);
    // Seluruh dock ikut bergeser (baris Reconnecting/notice tetap menempel di atas composer selama animasi).
    const dock = composer?.closest<HTMLElement>("[data-chat-dock]");
    if (dock && delta) animate(dock, { y: [delta, 0] }, TWEEN_BASE);
    if (landingSnapshot.greeting) setGreetingGhost(landingSnapshot.greeting);
  }, [isLanding, shouldReduceMotion]);
  useEffect(() => {
    // Percakapan baru/kosong: preview file dari percakapan sebelumnya ikut ditutup.
    if (isLanding) closeFilePreview();
  }, [isLanding]);
  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);
  useEffect(() => {
    if (search.q && search.q.trim()) void send(search.q.trim());
    // Hanya saat dipasang: kueri ?q= dikirim sekali; mengirim ulang tiap `send` berganti akan menggandakan pesan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const c = search.c;
    if (!c || c === conversationId) return;
    // Tak dikenal = metadata 404 DAN tanpa pesan (id valid selalu punya salah satunya); selain itu muat biasa. Galat jaringan: biarkan loadConversation menanganinya.
    const unknown = async () => !(await getConversation(c)) && (await listMessages(c).then((m) => m.length === 0, () => true));
    void unknown().then(
      (gone) => (gone ? navigate({ to: "/chat", search: (prev) => ({ ...prev, c: undefined }), replace: true }) : loadConversation(c)),
      () => loadConversation(c),
    );
    // Hanya saat parameter ?c= berubah: bergantung pada `conversationId` akan memuat ulang setiap kali percakapan aktif berganti dari dalam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.c]);
  // Keputusan produk 2026-10-01: saat jawaban digenerate layar TIDAK mengikuti teks baru. Giliran baru
  // menyelaraskan pesan user ke atas layar (awal jawaban langsung terlihat di bawahnya); sesudah itu tidak ada
  // scroll otomatis, sehingga jawaban panjang tidak perlu digulir naik-turun dua kali (HP & desktop).
  const alignTurnStart = useCallback(
    (userMessageId: string) => {
      window.requestAnimationFrame(() => {
        const container = scrollRef.current;
        const content = contentRef.current;
        const anchor = document.getElementById(`msg-${userMessageId}`);
        if (!container || !content || !anchor) return;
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
  // `atBottom` hanya dihitung saat ada event scroll; setelah auto-follow dihapus, konten yang tumbuh saat stream
  // (tanpa scroll) harus tetap memunculkan tombol "Ke pesan terbaru", jadi hitung ulang tiap tinggi konten berubah.
  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const update = () => {
      const scroller = scrollRef.current;
      if (scroller)
        setAtBottom(scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 48);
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
    if (!lastUserId || lastUserId === previousUserId) return; // update streaming: tidak menggeser scroll
    // Giliran baru = pesan baru DITAMBAHKAN pada percakapan yang sama (pesan pertama tidak berganti); ganti
    // percakapan/muat riwayat mengganti seluruh daftar sehingga bukan giliran baru.
    const sameThread = previousCount === 0 || firstId === previousFirstId;
    const isNewTurn = pending
      ? sameThread
      : previousCount > 0 && sameThread && messages.length - previousCount <= 2;
    if (isNewTurn) {
      alignTurnStart(lastUserId);
      return;
    }
    // Riwayat dimuat / ganti percakapan: buka di pesan terbaru seperti sebelumnya.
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
  // Lebar area chat (kolom + ruang rail) dibaca dari offsetWidth, satu kali per frame (K4); rail tidak memengaruhinya.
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
  // Tutup otomatis hanya di mode docked; tidak menyentuh pilihan tersimpan. Pulih saat ruang cukup lagi.
  const railNeedsClose = railNeedsAutoClose(railDocked, areaWidth);
  useEffect(() => {
    setRailAutoClosed(railNeedsClose && railOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat kebutuhan menutup berubah; toggle pengguna menimpa
  }, [railNeedsClose]);
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ messageId: string }>).detail;
      if (!detail?.messageId) return;
      window.requestAnimationFrame(() => highlightMessage(detail.messageId));
    };
    window.addEventListener(NOTIFICATION_FOCUS_EVENT, handler);
    return () => window.removeEventListener(NOTIFICATION_FOCUS_EVENT, handler);
  }, []);
  // Tinggi isi tanpa spacer + posisi gulir; null bila elemen belum ada. Membaca layout sinkron (tanpa paint).
  const measureTurnSpacer = useCallback(() => {
    const container = scrollRef.current;
    const content = contentRef.current;
    if (!container || !content) return null;
    // Tanpa mengubah minHeight: mengosongkannya sebentar membuat browser menjepit scrollTop dan menggeser pandangan.
    const last = content.lastElementChild;
    const contentTop = content.getBoundingClientRect().top;
    const naturalHeight = last
      ? last.getBoundingClientRect().bottom - contentTop + parseFloat(getComputedStyle(content).paddingBottom)
      : content.offsetHeight;
    const contentOffsetTop =
      content.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop;
    return { naturalHeight, scrollTop: container.scrollTop, clientHeight: container.clientHeight, contentOffsetTop };
  }, []);
  // Giliran selesai: kecilkan spacer sampai ruang kosong di bawah jawaban terakhir hilang, tanpa menggeser pandangan.
  const prevPendingRef = useRef(pending);
  useEffect(() => {
    const wasPending = prevPendingRef.current;
    prevPendingRef.current = pending;
    if (!wasPending || pending) return;
    const m = measureTurnSpacer();
    if (m) setTurnMinHeight(settleTurnMinHeight(m));
  }, [pending, measureTurnSpacer]);
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
    if (turnMinHeight !== undefined && !pending) {
      const m = measureTurnSpacer();
      if (m && shouldDropTurnSpacer(m)) setTurnMinHeight(undefined);
    }
  };
  // Jawaban kartu dari kartu sendiri atau dari composer (16d); satu jalur supaya jejak "Answered" konsisten.
  const submitAnswers = async (answers: AskUserQuestionAnswerInput[], rule?: CardRule): Promise<boolean> => {
    const asked = activeQuestion;
    if (!asked) return false;
    const scope = getChatDraftScope();
    const sent = await respondToAskUserQuestion(answers, rule, () => {
      if (rule) setSavedRules((rows) => [...rows, { scope, botMessageId: asked.botMessageId, pendingId: asked.pendingId, rule }]);
    });
    if (sent && scope === getChatDraftScope())
      setCompletedQuestions({ scope, botMessageId: asked.botMessageId, questions: asked.questions, answers });
    return sent;
  };
  const [expiredPendingId, setExpiredPendingId] = useState<string | null>(null);
  const activePendingId = activeQuestion?.pendingId;
  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ["inbox"] }); // kartu baru menunggu, dijawab, atau giliran selesai: badge Inbox ikut, tanpa menunggu polling 15 dtk
    // Server baru menutup izin saat jawaban diterima (sesudah pembacaan di atas): baca sekali lagi supaya badge tidak tersisa sampai polling berikutnya.
    const timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["inbox"] }), 1200);
    return () => clearTimeout(timer);
  }, [activePendingId, pending, queryClient]);
  // Teks di composer menjawab kartu satu-pertanyaan: pertanyaan = jawaban bebas, izin = Deny + arahan (kartu banyak langkah tetap dijawab di kartu).
  const questionExpired = Boolean(activeQuestion && activeQuestion.pendingId === expiredPendingId); // 14c-4: kartu sudah Expired, bukan lagi menunggu
  const soleQuestion = activeQuestion && !questionExpired && activeQuestion.questions.length === 1 ? activeQuestion.questions[0]! : null;
  const answerTarget =
    soleQuestion && cardKind(soleQuestion) !== "plan" && soleQuestion.tool !== "request_secret" // 26.5: rahasia tidak pernah dijawab dari composer
      ? {
          placeholder: cardKind(soleQuestion) === "approval" ? "Tell Works what to do instead" : "Type your own answer",
          onAnswer: async (text: string) => {
            const approval = cardKind(soleQuestion) === "approval";
            await submitAnswers([{ question: soleQuestion.question, selected: approval ? ["deny"] : [], other_text: text.slice(0, 2000) }]);
          },
        }
      : null;
  // Setelah jawaban, giliran dimuat ulang dari server dan id bubble sementara hilang: jejak Answered/Cancelled pindah ke pesan terakhir.
  const traceHostId = (botMessageId: string) => messages.find((x) => x.id === botMessageId || x.renderKey === botMessageId)?.id ?? messages.findLast((x) => x.role === "bot")?.id ?? messages.at(-1)?.id;
  const stopTurn = () => {
    const asked = activeQuestion;
    if (asked) {
      setCancelledQuestion({ scope: getChatDraftScope(), botMessageId: asked.botMessageId, question: asked.questions[0]?.question ?? "" });
      void closeActiveQuestion();
    }
    markSteerStopped(conversationId); // 14c-6: catatan yang belum disisipkan dibuang server
    cancelStream();
  };
  // Pil "waiting" hanya untuk kartu yang menunggu jawaban (Choice, Confirm, Approval), bukan kartu Plan.
  const waitingForAnswer = Boolean(activeQuestion && activeQuestion.pendingId !== expiredPendingId && activeQuestion.questions.some((q) => cardKind(q) !== "plan"));
  // Pesan yang diketik saat agent bekerja (AS-32): diantre di klien dan dikirim berurutan setelah giliran selesai.
  const [queued, setQueued] = useState<string[]>([]);
  useEffect(() => {
    if (pending || activeQuestion || queued.length === 0) return;
    const [next, ...rest] = queued;
    setQueued(rest);
    void send(next!);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat giliran selesai atau antrean berubah
  }, [pending, queued]);
  useEffect(() => setQueued([]), [conversationId]); // antrean milik percakapan yang sedang dibuka
  // 14c-6 (AS-42): Kirim saat giliran berjalan = steer. Tanpa giliran berjalan di server (mis. menunggu izin) atau antrean penuh: jatuh ke antrean AS-32.
  const steerNotes = useSteerNotes(conversationId);
  const removeWaitingSteer = (note: { id: string }) => {
    if (conversationId) void removeSteer(conversationId, note.id).catch(() => undefined);
  };
  const editSteer = (note: { id: string; text: string }) => {
    if (!conversationId) return;
    void removeSteer(conversationId, note.id).then(
      (removed) => removed && setChatPrefill(note.text, { append: true }), // sudah disisipkan = tidak bisa diubah lagi
      () => undefined,
    );
  };
  const steering = pending && Boolean(conversationId) && !incognito && !activeQuestion;
  const queueOrSteer = (text: string) => {
    if (!steering || !conversationId) return setQueued((current) => [...current, text]);
    void sendSteer(conversationId, text).then(
      (accepted) => accepted || setQueued((current) => [...current, text]),
      () => setQueued((current) => [...current, text]),
    );
  };
  useEffect(() => {
    onSteerUnused((texts) => setQueued((current) => [...current, ...texts])); // giliran selesai sebelum disisipkan: kirim sebagai pesan biasa
    return () => onSteerUnused(null);
  }, []);
  useEffect(() => {
    if (pending) clearSteer(conversationId); // giliran baru: catatan "tidak terkirim" milik giliran lama dilepas
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat giliran baru mulai
  }, [pending]);
  // Daftar langkah terbaru dari frame `todo_update` (N14b-30): tanpa polling; riwayat lama diambil sekali oleh kartu.
  const liveTodos = useMemo(() => [...messages].reverse().find((message) => message.todos !== undefined)?.todos, [messages]);
  const canForkLast = Boolean(tree) && !incognito && !pending && !treeBusy && !treeStale && !activeQuestion && messages.length > 0;
  // `--insw` (mockup side-chat v3): ruang yang diminta rail melayang; kolom gulir dan dock mengikutinya.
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
  const tocWide = areaWidth - railInset >= TOC_WIDE_MIN_PX;
  const goToChapter = (messageId: string) =>
    document.querySelector(`[data-chapter-id="${CSS.escape(messageId)}"]`)?.scrollIntoView({ block: "start", behavior: shouldReduceMotion ? "auto" : "smooth" });
  const focusComposer = () => {
    // Langsung dan sekali lagi di frame berikutnya: rAF ditunda saat jendela tidak terlihat, dan fokus tidak boleh tertinggal di opsi kartu.
    document.querySelector<HTMLElement>("[data-composer-input]")?.focus();
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-composer-input]")?.focus());
  };
  useShortcut("mod+shift+a", () => setArchiveOpen(true), { allowInInput: true, description: "Archived conversations" });
  useAppCommandEvent("side-chat", () => isChatTab && void openBtw());
  useShortcut("mod+;", () => isChatTab && openBtw(), { allowInInput: true, description: "Side chat" });
  useShortcut("/", focusComposer, {
    enabled: isChatTab,
    description: "Focus the message field",
  });
  const reuploadFile = () => {
    closeFilePreview();
    focusComposer();
  };
  const centerColumn = (
    <ChaptersProvider value={chaptersApi}>
    <div
      data-chat-page=""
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
      {/* Pemulihan senyap berjalan di latar; banner hanya jaring pengaman setelah semua percobaan habis. */}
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
      {/* Landing tidak punya dock: banner offline (backend tak terjangkau) tampil di atas sapaan. */}
      {isLanding && !openingConversation && noticeKind === "offline" && <div className="pt-3"><ChatNotice kind="offline" /></div>}
      {isLanding && !openingConversation && (
        <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center p-4">
          <ChatLandingState />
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
                // Divider di atas giliran yang di-pin: sebelum pertanyaan pengguna yang mendahului jawaban itu.
                const next = messages[index + 1];
                const chapter = m.role === "user" && next?.role === "bot" ? chaptersApi.byMessage.get(next.id) : chaptersApi.byMessage.get(m.id);
                const showDivider = chapter && (m.role === "user" ? next?.role === "bot" : messages[index - 1]?.role !== "user");
                return (
                  <Fragment key={m.renderKey ?? m.id}>
                    {showDivider ? <ChapterDivider chapter={chapter} /> : null}
                    <ChatMessageViewport
                      messageId={m.id}
                      virtualize={messages.length > VIRTUALIZE_AFTER}
                      active={Boolean(m.streaming || index === messages.length - 1)}
                    >
                      <ChatMessageItem
                        message={m}
                        pending={pending}
                        lastRequestMessageId={lastRequest?.messageId}
                        reduceMotion={shouldReduceMotion}
                        onRetry={retry}
                        isLast={index === messages.length - 1}
                        turnNo={messages.slice(0, index).filter((x) => x.role === "user").length || undefined}
                        turnStartedAt={messages[index - 1]?.role === "user" ? messages[index - 1]!.createdAt : undefined}
                        onRepairDiagram={repairDiagram}
                        onSend={(text) => void send(text)}
                        onOpenPanel={(artifact) => openFilePreview({ kind: "artifact", artifact })}
                        onRespondToAction={(messageId, decisions) =>
                          respondToAction({ messageId, decisions })
                        }
                      />
                    </ChatMessageViewport>
                    {savedRules.filter((row) => row.scope === getChatDraftScope() && traceHostId(row.botMessageId) === m.id).map((row) => (
                      <div key={row.pendingId} className="mt-3">
                        <RuleSavedRow rule={row.rule} onManage={() => void navigate({ to: "/settings", search: { section: "approvals" } })} />
                      </div>
                    ))}
                    {activeQuestion?.botMessageId === m.id ? (
                      <div className="mt-3" data-question-host="">
                        {activeQuestion.questions[0]?.tool === "request_secret" ? (
                        <SecretCard
                          key={activeQuestion.pendingId}
                          autoFocus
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
                          onOther={focusComposer}
                          onSubmit={submitAnswers}
                          onClose={() => void closeActiveQuestion()}
                          onExpired={() => {
                            setExpiredPendingId(activeQuestion.pendingId);
                            void settleExpiredQuestion(activeQuestion.pendingId).then(() => queryClient.invalidateQueries({ queryKey: ["inbox"] }));
                          }}
                        />
                        )}
                      </div>
                    ) : null}
                    {cancelledQuestion?.scope === getChatDraftScope() && traceHostId(cancelledQuestion.botMessageId) === m.id ? (
                      <div className="mt-3">
                        <QuestionCancelled question={cancelledQuestion.question} />
                      </div>
                    ) : null}
                    {completedQuestions?.scope === getChatDraftScope() && traceHostId(completedQuestions.botMessageId) === m.id && !(completedQuestions.questions[0] && cardKind(completedQuestions.questions[0]) === "approval") && completedQuestions.questions[0]?.tool !== "request_secret" ? (
                      <div className="mt-3">
                        <QuestionAnswered questions={completedQuestions.questions} answers={completedQuestions.answers} />
                      </div>
                    ) : null}
                  </Fragment>
                );
              })}
              {steerNotes.map((note) => (
                <SteerNote key={note.id} text={note.text} state={note.state} />
              ))}
            </div>
          </div>
          <FeatureBoundary label="explain">
            <ChatExplainMarkers messages={messages} contentRef={contentRef} underline={marginExplain} margin={marginCardsAllowed({ enabled: marginExplain, railOpen: railShown, sidePanelOpen: Boolean(sideChatState?.panelOpen) || Boolean(previewFile), areaWidth, chatCount: isMultiPane && !workspaceLayout.filledGroupId ? visiblePanes : visibleChatCount() })} />
          </FeatureBoundary>
          <div ref={dockRef} data-chat-dock="" className="absolute inset-x-0 bottom-0 transition-[padding] duration-(--duration-base) ease-(--ease-standard) motion-reduce:transition-none" style={{ paddingRight: "var(--railpush)" }}>
          <ChatDock notice={<ChatNotice kind={noticeKind} contextPercent={contextRatio === null ? null : Math.min(100, Math.round(contextRatio * 100))} onCompact={runCompact} onRaiseLimit={() => void navigate({ to: "/settings", search: { section: "usage" } })} />} showJump={!atBottom && !activeQuestion} onJump={() => scrollToBottom()} steerStrip={<ChatSteerStrip notes={steerNotes} onEdit={editSteer} onRemove={removeWaitingSteer} />} queued={queued} onDequeue={(index) => setQueued((current) => current.filter((_, position) => position !== index))} hint={waitingForAnswer ? <DockHint icon={ArrowUp} text="Works is waiting for your answer" /> : slashHint ? <DockHint icon={Info} text={slashHint} /> : undefined} onHintClick={waitingForAnswer ? () => document.querySelector("[data-question-host]")?.scrollIntoView({ block: "nearest", behavior: "smooth" }) : undefined} styleBar={<StyleDashboard conversationId={incognito ? null : conversationId} onOpenSettings={() => void navigate({ to: "/settings", search: { section: "chat" } })} />}>
            {!incognito ? <ChatBrowserBanner conversationId={conversationId} pending={pending} onStopped={stopTurn} /> : null}
            {!incognito ? <ChatGoalBar conversationId={conversationId} streaming={pending} onContinue={send} /> : null}
            {!incognito ? <ChatTodoProgress conversationId={conversationId} live={liveTodos} /> : null}
            <ChatComposer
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
  const activeChatPaneBody = (
    <ChatDropZone className={`relative min-h-0 w-full flex-1 overflow-hidden bg-background flex flex-col `}>
      <SetupBanner />
      <div className="relative z-(--z-raised) flex min-h-0 flex-1 overflow-hidden">
        <div className="min-h-0 min-w-0 flex-1">
          <SideChatLayout
            open={Boolean(sideChatState?.panelOpen)}
            main={
              <div ref={chatAreaRef} data-chat-area="" style={{ "--insw": `${railInset}px`, "--railpush": railInset > 0 ? SESSION_RAIL_PUSH_CSS : "0px" } as CSSProperties} className="relative h-full min-h-0 w-full min-w-0">
                {centerColumn}
            {!inspectorOff && <SessionRail open={railShown} docked={railDocked} onDismiss={toggleRail} resetKey={conversationId}>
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
            </SessionRail>}
              </div>
            }
            panel={
              <SideChatPanel
                className="h-full w-full"
                conversationTitle={activeConversation?.title || "New conversation"}
                userName={userName}
                actions={<SideChatLayoutMenu />}
                onNewTab={() => openBtw(undefined, true)}
                onSendToMain={(text) => {
                  setChatPrefill(text);
                  focusComposer();
                }}
                onFocusMain={focusComposer}
              />
            }
          />
        </div>
        {previewFile && (
          <ChatFilePreviewPanel
            file={previewFile}
            onClose={closeFilePreview}
            onReupload={reuploadFile}
            onSend={handlePreviewSend}
          />
        )}
      </div>
    </ChatDropZone>
  );

  return (
    <>
      <ChatArchiveDialog open={archiveOpen} onOpenChange={setArchiveOpen} />
      <div className="flex h-full min-h-0 w-full flex-col">
        {isMultiPane ? <WorkspacePresetBar /> : null}
        <WorkspaceSplitView
          renderPaneActions={({ isActive, visiblePanes: panesCount }) => {
            if (!isActive) return undefined;
            const showChatControls = isChatTab && (!isLanding || openingConversation || incognito);
            if (panesCount > 1 && !showChatControls) return undefined;
            return (
              <>
                {panesCount === 1 ? <WorkspaceLayoutTrigger /> : null}
                {showChatControls ? (
                  <>
                    <ChatModeBadge conversationId={incognito ? null : conversationId} />
                    <ChatRunStatus
                      message={questionExpired ? undefined : messages.findLast((m) => m.role === "bot" && m.streaming)}
                      waiting={Boolean(activeQuestion) && !questionExpired}
                    />
                    <ChatToolbarActions
                      railOpen={railShown}
                      onToggleRail={inspectorOff ? undefined : toggleRail}
                      running={chatStreaming}
                      menu={
                        <ConversationMenu
                          conversation={incognito || !activeConversation ? null : activeConversation}
                          onBackgroundTasks={
                            inspectorOff
                              ? undefined
                              : () => {
                                  setRailOpen(true);
                                  setRailAutoClosed(false);
                                  writeRailOpen(true);
                                }
                          }
                          onPlan={() => void runMode("plan")}
                          onSetGoal={(text) => void runGoal({ kind: "set", text: text.slice(0, 1000) })}
                          onRename={(title) => activeConversation && void renameConversationTitle(activeConversation.id, title)}
                          onArchive={() => activeConversation && void archiveConversation(activeConversation, true)}
                          onFork={canForkLast ? () => void forkConversationAt(messages[messages.length - 1]!.id) : undefined}
                          onSideChat={conversationId && !incognito ? () => openBtw() : undefined}
                          incognito={incognito}
                          onChapters={incognito ? undefined : () => chaptersApi.setTocOpen(true)}
                          hasChapters={chaptersApi.chapters.length > 0}
                          onIncognito={() => toggleIncognito(!incognito)}
                          onCompact={conversationId && !incognito ? () => void runCompact() : undefined}
                          onRunInBackground={chatStreaming && conversationId && !incognito ? () => void moveToBackground() : undefined}
                          onExport={incognito || !activeConversation ? undefined : exportConversation}
                        />
                      }
                    />
                  </>
                ) : null}
              </>
            );
          }}
          renderActivePaneBody={({ groupId, activeTab }) => {
            const paneIsChat = activeTab?.kind === "chat";
            return (
              <>
                {!paneIsChat ? (
                  <WorkspaceTabViewport
                    tab={activeTab}
                    onNewTab={() => workspaceActions.openNewChat(groupId)}
                    onWakeTab={(tabId) => workspaceActions.wakeTab(groupId, tabId)}
                  />
                ) : null}
                <div className={paneIsChat ? "flex min-h-0 w-full flex-1 flex-col" : "hidden"}>
                  {activeChatPaneBody}
                </div>
              </>
            );
          }}
        />
      </div>
    </>
  );
}
