import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, PanelLeftOpen, PanelRightOpen } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useWorksChat } from "@/lib/use-works-chat";
import { collectUsedPrompts } from "@/lib/follow-up-chip-rules";
import { ChatMessageViewport } from "@/components/chat-message-viewport";
import { ChatMessageItem } from "@/components/chat-message-item";
import { AiExplainabilityProvider } from "@/components/ai-explain-popover";
import { ChatComposer } from "@/components/chat-composer";
import { ChatExplainGutter } from "@/components/chat-explain-gutter";
import { ChatSideChatHost } from "@/components/chat-side-chat";
import { useOpenSideChat } from "@/hooks/use-open-side-chat";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { pluginCommandsApi } from "@/lib/plugin-commands-api";
import { compactConversation } from "@/lib/compact-command";
import { learnFromSource } from "@/lib/learn-command";
import { ChatTodoProgress } from "@/components/chat-todo-progress";
import { ChatGoalBar } from "@/components/chat-goal-bar";
import { ChatModeBar } from "@/components/chat-mode-bar";
import { workModeApi, type WorkMode } from "@/lib/work-mode";
import { backgroundApi } from "@/lib/bg-command";
import { goalApi, type GoalCommand } from "@/lib/goal-command";
import { getConversationModel, resolveModelArg, setConversationModel } from "@/lib/model-command";
import { AppToolbar } from "@/components/app-toolbar";
import { ChatFileChanges } from "@/components/chat-file-changes";
import { useAppShell } from "@/lib/app-shell";
import { ChatDropZone } from "@/components/chat-dropzone";
import { ChatLandingState } from "@/components/chat-landing-state";
import { ChatHistorySidebar } from "@/components/chat-history-sidebar";
import { SetupBanner } from "@/components/setup-banner";
import { ChatHistorySearchModal } from "@/components/chat-history-search-modal";
import { ChatArchiveDialog, ChatArchiveBanner } from "@/components/chat-archive-dialog";
import { ChatForkOrigin } from "@/components/chat-fork-origin";
import { ChatArtifactPanel } from "@/components/chat-artifact-panel";
import type { ArtifactEntry } from "@/components/chat-artifact-panel";
import { ChatFilesPanel } from "@/components/chat-files-panel";
import { ChatFilePreviewPanel } from "@/components/chat-file-preview-panel";
import { closeFilePreview, useFilePreview } from "@/lib/file-preview";
import { isInlineArtifact } from "@/components/chat-artifact-block";
import {
  ChatAskUserQuestion,
  ChatQuestionAnswerSummary,
} from "@/components/chat-ask-user-question";
import type { AskUserQuestionAnswerInput } from "@/lib/chat-sse";
import { NOTIFICATION_FOCUS_EVENT } from "@/lib/chat-notifications";
import { PanelResizeHandle } from "@/components/panel-resize-handle";
import { usePanelWidth } from "@/hooks/use-panel-width";
import { highlightMessage } from "@/lib/highlight-message";
import {
  abortDetachedRuns,
  startNewConversation,
  startConversationStatusSync,
  useChatStore,
  getChatDraftScope,
  loadConversation,
} from "@/lib/chat-store";
import { useShortcut } from "@/hooks/use-shortcut";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { UnstyledButton } from "@/components/ui/unstyled";
import { buttonVariants } from "@/components/ui/button";

// Lebar panel (px). Panel melayang di atas kolom chat, jadi kolom chat hanya
// bergeser bila panel benar-benar menabrak konten (lihat centerPadding).
const HISTORY_WIDTH = { key: "works-bot-history-width", initial: 288, min: 256, max: 416 };
const ARTIFACT_WIDTH = { key: "works-bot-artifact-width", initial: 480, min: 384, max: 704 };
const FILES_PANEL_WIDTH = 352;
const CHAT_CONTENT_WIDTH = "48rem";

type ViewportMode = "mobile" | "medium" | "wide";

/**
 * Sidebar aplikasi (w-52 = 208 px, tampil mulai 768 px) mengambil ruang dari halaman chat, jadi breakpoint dihitung dari lebar
 * AREA chat (jendela dikurangi sidebar), bukan lebar jendela. Di bawah 768 px sidebar tersembunyi dan chat memakai seluruh lebar.
 */
const APP_SIDEBAR_PX = 208;
// Sidebar yang dilipat pengguna (toggle di toolbar) tidak mengambil ruang, jadi breakpoint ikut bergeser.
const wideQuery = (sidebarPx: number) => `(min-width: ${1280 + sidebarPx}px)`;
const mediumQuery = (sidebarPx: number) => `(min-width: ${768 + sidebarPx}px)`;

function getViewportMode(sidebarPx: number = APP_SIDEBAR_PX): ViewportMode {
  if (typeof window === "undefined") return "mobile";
  if (window.matchMedia(wideQuery(sidebarPx)).matches) return "wide";
  if (window.matchMedia(mediumQuery(sidebarPx)).matches) return "medium";
  return "mobile";
}

export const Route = createFileRoute("/chat")({
  // q = pesan awal; c = buka percakapan itu (tautan dari Inbox, notifikasi, dan riwayat tugas)
  validateSearch: (search: Record<string, unknown>): { q?: string; c?: string } => ({
    q: typeof search.q === "string" ? search.q : undefined,
    c: typeof search.c === "string" && search.c ? search.c : undefined,
  }),
  component: BotPage,
});

function BotPage() {
  const { t } = useI18n();
  const shouldReduceMotion = useReducedMotion();
  const { activeConversation, tree, treeStale, treeRecoveryExhausted, treeBusy, incognito } =
    useChatStore();
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [completedQuestions, setCompletedQuestions] = useState<{
    scope: string;
    answers: AskUserQuestionAnswerInput[];
  } | null>(null);
  const search = useSearch({ from: "/chat" });
  const {
    messages,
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
    respondToAskUserQuestion,
    pinActiveQuestion,
    closeActiveQuestion,
    cancelStream,
    userName,
  } = useWorksChat();
  const openSideChat = useOpenSideChat(conversationId, incognito);
  const queryClient = useQueryClient();
  const pluginCommands = useQuery({ queryKey: ["plugin-commands"], queryFn: pluginCommandsApi.list, staleTime: 60_000, retry: false }).data;
  // `/compact [fokus]` (15.3-c) dijalankan sebagai perintah, bukan dikirim sebagai pesan.
  // `/model [nama]` (15.3-d): tanpa nama menampilkan pilihan; dengan nama mengganti model percakapan ini (`auto` = otomatis).
  const runModel = async (arg?: string): Promise<void> => {
    if (incognito || !conversationId) {
      toast.error(t("bot.modelNeedsConversation"));
      return;
    }
    try {
      const state = await getConversationModel(conversationId);
      if (!arg) {
        const list = state.available.map((item) => item.id).slice(0, 12).join(", ");
        toast.info(t("bot.modelCurrent", { current: state.model ?? t("bot.modelAuto"), list }));
        return;
      }
      const choice = resolveModelArg(arg, state.available);
      if (choice.kind === "unknown") {
        toast.error(t("bot.modelUnknown"));
        return;
      }
      const next = choice.kind === "auto" ? null : choice.id;
      if (next === state.model) {
        toast.info(t("bot.modelSame", { model: next ?? t("bot.modelAuto") }));
        return;
      }
      await setConversationModel(conversationId, next);
      toast.success(next ? t("bot.modelSet", { model: next }) : t("bot.modelCleared"));
    } catch {
      toast.error(t("bot.modelFailed"));
    }
  };
  // `/plan`, `/manual`, `/auto` (18.6): mengganti mode pengerjaan; tanpa percakapan tersimpan mengatur mode untuk percakapan berikutnya.
  const runMode = async (next: WorkMode): Promise<void> => {
    try {
      if (incognito) {
        toast.error(t("bot.modeFailed"));
        return;
      }
      if (conversationId) await workModeApi.set(conversationId, next);
      else await workModeApi.setLastMode(next);
      await queryClient.invalidateQueries({ queryKey: ["work-mode"] });
      toast.success(t("bot.modeSet", { mode: t(`bot.mode_${next}`) }));
    } catch {
      toast.error(t("bot.modeFailed"));
    }
  };
  // `/learn <folder|URL>` (15.4-d): hanya mengusulkan skill ke antrean persetujuan; tidak mengirim pesan ke percakapan.
  const runLearn = async (source?: string): Promise<void> => {
    if (!source) {
      toast.info(t("bot.learnUsage"));
      return;
    }
    const loading = toast.loading(t("bot.learnWorking"));
    try {
      const result = await learnFromSource(source);
      toast.success(t("bot.learnDone", { name: result.proposal.payload.name }), { id: loading });
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t("bot.learnFailed"), { id: loading });
    }
  };
  // `/goal [tujuan|clear]` (15.5-b): tujuan tersimpan per percakapan; ChatGoalBar yang menggerakkan giliran lanjutan.
  const runGoal = async (command: GoalCommand): Promise<void> => {
    if (incognito || !conversationId) {
      toast.error(t("bot.goalNeedsConversation"));
      return;
    }
    try {
      if (command.kind === "set") {
        await goalApi.set(conversationId, command.text);
        toast.success(t("bot.goalSet"));
      } else if (command.kind === "clear") {
        await goalApi.clear(conversationId);
        toast.success(t("bot.goalCleared"));
      } else {
        const current = await goalApi.get(conversationId);
        toast.info(current ? t("bot.goalStatus", { text: current.text, phase: t(`bot.goal_${current.phase}`), steps: current.steps, max: current.max_steps }) : t("bot.goalNone"));
      }
      await queryClient.invalidateQueries({ queryKey: ["goal", conversationId] });
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t("bot.goalNone"));
    }
  };
  // `/bg <tugas>` (15.5-f): sesi agent di percakapan baru; hasilnya lewat notifikasi dan Inbox, chat ini tidak terganggu.
  const runBackground = async (instruction?: string): Promise<void> => {
    if (!instruction) {
      toast.info(t("bot.bgUsage"));
      return;
    }
    try {
      await backgroundApi.start(instruction, incognito ? null : conversationId);
      toast.success(t("bot.bgStarted"));
      await queryClient.invalidateQueries({ queryKey: ["inbox"] });
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t("bot.bgFailed"));
    }
  };
  const runCompact = async (focus?: string): Promise<void> => {
    if (incognito || !conversationId) {
      toast.error(t("bot.compactNeedsConversation"));
      return;
    }
    try {
      const result = await compactConversation(conversationId, focus);
      if (result.compacted) {
        const n = result.messages_summarized ?? 0;
        const m = result.memories_saved ?? 0;
        toast.success(m > 0 ? t("bot.compactDoneMemories", { n, m }) : t("bot.compactDone", { n }));
      } else if (result.reason === "summary_rejected") toast.error(t("bot.compactRejected"));
      else if (result.reason === "summary_disabled") toast.error(t("bot.compactDisabled"));
      else if (result.reason === "busy") toast.info(t("bot.compactBusy"));
      else toast.info(t("bot.compactNothing"));
    } catch {
      toast.error(t("bot.compactFailed"));
    }
  };
  const openBtw = (anchorMessageId?: string) => {
    const anchor = anchorMessageId ?? [...messages].reverse().find((message) => message.role === "bot" && !message.streaming)?.id;
    if (!anchor || !openSideChat(anchor)) toast.error(t("bot.sideChatOpenNeedsAnswer"));
  };
  // Banner arsip harus menerima perubahan lintas tab meskipun sidebar ditutup.
  // Store berbagi satu kanal melalui refcount dengan sidebar yang sedang terbuka.
  useEffect(() => startConversationStatusSync(), []);
  const usedPrompts = collectUsedPrompts(messages);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const contentRef = useRef<HTMLDivElement>(null);
  // Ruang kosong secukupnya di bawah giliran aktif supaya pesan user BISA diselaraskan ke atas layar walau jawaban masih pendek.
  const [turnMinHeight, setTurnMinHeight] = useState<number | undefined>(undefined);
  const prevMessageCountRef = useRef(0);
  const prevFirstMessageIdRef = useRef<string | null>(null);
  const lastUserMessageIdRef = useRef<string | null>(null);
  const { collapsed: appSidebarCollapsed } = useAppShell();
  const appSidebarPx = appSidebarCollapsed ? 0 : APP_SIDEBAR_PX;
  const [viewportMode, setViewportMode] = useState<ViewportMode>(() => getViewportMode(appSidebarPx));
  // Pergeseran kolom chat ke kiri (px) agar kartu Explain muat di kanan; dihitung ChatExplainGutter.
  const [explainShift, setExplainShift] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(() => getViewportMode(appSidebarPx) === "wide");
  const branchScope = tree
    ? `${tree.conversationId}:${tree.activeLeafId ?? "root"}`
    : conversationId;
  useEffect(() => {
    setActiveArtifact(null);
    closeFilePreview();
    setCompletedQuestions(null);
  }, [branchScope]);
  const [historyWidth, setHistoryWidth] = usePanelWidth(
    HISTORY_WIDTH.key,
    HISTORY_WIDTH.initial,
    HISTORY_WIDTH.min,
    HISTORY_WIDTH.max,
  );
  const [artifactWidth, setArtifactWidth] = usePanelWidth(
    ARTIFACT_WIDTH.key,
    ARTIFACT_WIDTH.initial,
    ARTIFACT_WIDTH.min,
    ARTIFACT_WIDTH.max,
  );
  // Dilacak via REFERENSI OBJEK artifact, BUKAN id pesan -- chat-store.ts
  // mengganti id pesan bot dari id sementara (client) ke id asli (backend)
  // begitu stream selesai (`frame.message_id` di done handler), tapi TIDAK
  // menyentuh field `artifact`-nya (referensinya tetap sama). Kalau dilacak
  // via id, id yg tersimpan jadi basi persis saat auto-buka terjadi di
  // pesan yg BARU dikirim (masih id sementara) -- panel jadi terbuka tapi
  // kosong (activeId tidak match pesan mana pun). `activeArtifactId` di
  // bawah SELALU diturunkan ulang tiap render dari referensi ini.
  const [activeArtifact, setActiveArtifact] = useState<Record<string, unknown> | null>(null);
  const [filesOpen, setFilesOpen] = useState(false);
  const previewFile = useFilePreview();
  const [sidebarPeek, setSidebarPeek] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [filesPeek, setFilesPeek] = useState(false);
  const sidebarPeekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filesPeekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openSidebarPeek = () => {
    if (sidebarPeekTimer.current) clearTimeout(sidebarPeekTimer.current);
    setSidebarPeek(true);
  };
  const scheduleCloseSidebarPeek = () => {
    if (sidebarPeekTimer.current) clearTimeout(sidebarPeekTimer.current);
    sidebarPeekTimer.current = setTimeout(() => setSidebarPeek(false), 250);
  };
  const openFilesPeek = () => {
    if (filesPeekTimer.current) clearTimeout(filesPeekTimer.current);
    setFilesPeek(true);
  };
  const scheduleCloseFilesPeek = () => {
    if (filesPeekTimer.current) clearTimeout(filesPeekTimer.current);
    filesPeekTimer.current = setTimeout(() => setFilesPeek(false), 250);
  };
  // Menutup lewat tombol X panel harus benar-benar menutup, walau kursor
  // masih hover di atas panel (yang selalu terjadi tepat setelah klik X).
  const closeSidebarCompletely = () => {
    if (sidebarPeekTimer.current) clearTimeout(sidebarPeekTimer.current);
    setSidebarOpen(false);
    setSidebarPeek(false);
  };
  const toggleSidebarLock = () => {
    if (sidebarOpen) {
      closeSidebarCompletely();
      return;
    }
    if (sidebarPeekTimer.current) clearTimeout(sidebarPeekTimer.current);
    setSidebarOpen(true);
  };
  const closeFilesCompletely = () => {
    if (filesPeekTimer.current) clearTimeout(filesPeekTimer.current);
    setFilesOpen(false);
    setFilesPeek(false);
  };
  // Tombol header panel file: saat hanya "mengintip" (hover) -> kunci terbuka;
  // saat sudah terkunci -> tutup.
  const toggleFilesLock = () => {
    if (filesOpen) {
      closeFilesCompletely();
      return;
    }
    if (filesPeekTimer.current) clearTimeout(filesPeekTimer.current);
    setActiveArtifact(null);
    setFilesOpen(true);
  };
  const closeRightPanel = () => {
    closeFilesCompletely();
    setActiveArtifact(null);
    closeFilePreview();
  };
  const openSidebar = () => {
    if (viewportMode === "medium") closeRightPanel();
    setSidebarOpen(true);
  };
  const openFiles = () => {
    if (viewportMode === "medium") setSidebarOpen(false);
    setActiveArtifact(null);
    setFilesOpen(true);
  };
  // Stream percakapan yang ditinggalkan hanya dilanjutkan selama pengguna masih di /bot.
  useEffect(() => abortDetachedRuns, []);
  useEffect(() => {
    return () => {
      if (sidebarPeekTimer.current) clearTimeout(sidebarPeekTimer.current);
      if (filesPeekTimer.current) clearTimeout(filesPeekTimer.current);
    };
  }, []);
  const artifactEntries: ArtifactEntry[] = messages.flatMap((m) =>
    (m.artifacts ?? []).flatMap((artifact, artifactIndex) => {
      const type = typeof artifact.type === "string" ? artifact.type : "";
      if (type === "action" || type === "suggestions") return [];
      return [{ id: `${m.id}:${artifactIndex}`, messageId: m.id, artifact }];
    }),
  );
  const activeArtifactEntry = activeArtifact
    ? artifactEntries.find((entry) => entry.artifact === activeArtifact)
    : undefined;
  const activeArtifactId = activeArtifactEntry?.id ?? null;
  const seenArtifactIdsRef = useRef<Set<string>>(new Set());
  const lastConversationIdRef = useRef<string | null | undefined>(undefined);
  const lastFirstMessageIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Artifact yang isInlineArtifact()-nya true (table/chart/diagram/dll,
    // atau web-app dengan display_hint "inline") sudah langsung terlihat
    // penuh di kolom chat -- tidak perlu auto-buka panel. Sisanya
    // (image/tipe baru yang belum dikenal, atau web-app dengan display_hint
    // "panel") cuma tampil sebagai card kecil di chat, jadi begitu selesai
    // dibuat kita auto-buka panel supaya user tidak perlu klik ekstra.
    const qualifying = artifactEntries.filter((entry) => !isInlineArtifact(entry.artifact));
    const firstMessageId = messages[0]?.id;
    const idChanged = lastConversationIdRef.current !== conversationId;
    // conversationId percakapan BARU berubah dari null -> id asli SETELAH
    // backend menyimpannya (di frame SSE "done", MENYUSUL frame "artifact"
    // yg memicu auto-buka) -- messages TIDAK diganti, pesan pertama masih
    // sama. Itu BUKAN pergantian percakapan sungguhan (user pindah/mulai
    // baru SELALU mengganti seluruh array messages), jadi jangan reset
    // panel yang baru saja auto-terbuka -- deteksi via identitas pesan
    // pertama, bukan cuma conversationId, supaya tidak salah tutup.
    const isSettlingNewConversationId =
      idChanged &&
      lastConversationIdRef.current === null &&
      firstMessageId !== undefined &&
      firstMessageId === lastFirstMessageIdRef.current;
    lastConversationIdRef.current = conversationId;
    lastFirstMessageIdRef.current = firstMessageId;
    if (idChanged && !isSettlingNewConversationId) {
      // Percakapan baru dimuat/diganti -- tandai artifact yang SUDAH ADA
      // sebagai "sudah dilihat" supaya TIDAK memicu auto-buka, dan tutup
      // panel Files/Artifact yang mungkin masih terbuka dari percakapan
      // sebelumnya (mencegah panel "menyangkut" kosong di percakapan baru).
      seenArtifactIdsRef.current = new Set(qualifying.map((entry) => entry.id));
      setFilesOpen(false);
      setActiveArtifact(null);
      return;
    }
    const newOnes = qualifying.filter((entry) => !seenArtifactIdsRef.current.has(entry.id));
    if (newOnes.length === 0) return;
    newOnes.forEach((entry) => seenArtifactIdsRef.current.add(entry.id));
    if (!activeArtifact) {
      // Langsung buka file yang baru dibuat, bukan sekadar daftar sidebar.
      setActiveArtifact(newOnes[newOnes.length - 1].artifact);
    }
  }, [messages, artifactEntries, conversationId, activeArtifact]);
  const isLanding = messages.length === 0 && !chatStreaming ;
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
    if (search.c && search.c !== conversationId) void loadConversation(search.c);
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
    if (activeArtifactId) setFilesOpen(false);
  }, [activeArtifactId]);
  useEffect(() => {
    const mediumList = window.matchMedia(mediumQuery(appSidebarPx));
    const wideList = window.matchMedia(wideQuery(appSidebarPx));
    const updateViewportMode = () => setViewportMode(getViewportMode(appSidebarPx));
    updateViewportMode();
    mediumList.addEventListener("change", updateViewportMode);
    wideList.addEventListener("change", updateViewportMode);
    return () => {
      mediumList.removeEventListener("change", updateViewportMode);
      wideList.removeEventListener("change", updateViewportMode);
    };
  }, [appSidebarPx]);
  useEffect(() => {
    if (viewportMode === "wide") {
      setSidebarOpen(true);
      return;
    }
    if (sidebarPeekTimer.current) clearTimeout(sidebarPeekTimer.current);
    if (filesPeekTimer.current) clearTimeout(filesPeekTimer.current);
    setSidebarOpen(false);
    setSidebarPeek(false);
    setFilesPeek(false);
  }, [viewportMode]);
  useEffect(() => {
    if (viewportMode === "medium" && (activeArtifactId || filesOpen || previewFile)) {
      setSidebarOpen(false);
    }
  }, [viewportMode, activeArtifactId, filesOpen, previewFile]);
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ messageId: string }>).detail;
      if (!detail?.messageId) return;
      window.requestAnimationFrame(() => highlightMessage(detail.messageId));
    };
    window.addEventListener(NOTIFICATION_FOCUS_EVENT, handler);
    return () => window.removeEventListener(NOTIFICATION_FOCUS_EVENT, handler);
  }, []);
  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
  };
  const historyPanelVisible = sidebarOpen || sidebarPeek;
  const rightPanelVisible = Boolean(activeArtifactId || filesOpen || filesPeek || previewFile);
  // Preview file memakai lebar yang sama dengan panel artifact (butuh ruang untuk PDF/gambar).
  const rightPanelIsArtifact = Boolean(activeArtifactId || previewFile);
  const rightPanelWidth = rightPanelIsArtifact ? artifactWidth : FILES_PANEL_WIDTH;
  // Kolom chat (max 48rem) tetap di tengah halaman; hanya digeser sebesar bagian
  // panel yang menabrak area konten (+1rem napas), 0 bila masih ada ruang kosong.
  const overlapPadding = (panelWidth: number) =>
    `max(0px, calc(${panelWidth}px - (100% - ${CHAT_CONTENT_WIDTH}) / 2 + 1rem))`;
  const centerPadding = {
    paddingLeft: historyPanelVisible ? overlapPadding(historyWidth) : 0,
    paddingRight: rightPanelVisible ? overlapPadding(rightPanelWidth) : 0,
  };
  const jumpToArtifactMessage = (messageId: string) => {
    if (viewportMode !== "wide") setActiveArtifact(null);
    window.requestAnimationFrame(() => highlightMessage(messageId));
  };
  const focusComposer = () => {
    window.requestAnimationFrame(() =>
      document.querySelector<HTMLElement>("[data-composer-input]")?.focus(),
    );
  };
  useShortcut("mod+k", () => setSearchModalOpen(true), {
    description: t("bot.shortcutSearch"),
  });
  // Alias lama untuk Ctrl+N (shortcut global); tanpa deskripsi supaya bantuan tidak memuat dua baris New chat.
  useShortcut("mod+shift+o", () => startNewConversation());
  useShortcut("mod+shift+a", () => setArchiveOpen(true), { description: t("bot.archiveTitle") });
  useShortcut("/", focusComposer, {
    description: t("bot.shortcutFocusComposer"),
  });
  const reuploadFile = () => {
    closeRightPanel();
    focusComposer();
  };
  const centerColumn = (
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
          <span>{t("bot.treeNeedsReload")}</span>
          <UnstyledButton
            type="button"
            className={buttonVariants({ variant: "secondary", size: "sm", className: "min-h-10 px-3" })}
            disabled={treeBusy}
            onClick={() => void loadConversation(conversationId)}
          >
            {t("bot.treeReload")}
          </UnstyledButton>
        </div>
      )}
      {tree && !pending && !activeQuestion && messages.at(-1)?.role === "user" && (
        <p className="border-b border-border px-4 py-2 text-body text-muted-foreground" role="status">
          {t("bot.treeUnanswered")}
        </p>
      )}
      {isLanding && (
        <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center p-4">
          <ChatLandingState />
        </div>
      )}
      {!isLanding && (
        <>
          <div
            ref={scrollRef}
            data-page-scroll
            className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6"
            onScroll={handleScroll}
          >
            <div
              ref={contentRef}
              data-chat-column
              style={{
                minHeight: turnMinHeight,
                transform: explainShift ? `translateX(-${explainShift}px)` : undefined,
              }}
              className="mx-auto max-w-3xl space-y-8 pt-4 pb-28 transition-transform duration-(--duration-base) ease-(--ease-standard)"
            >
              {messages.map((m, index) => {
                const trigger = m.role === "bot" ? messages[index - 1] : undefined;
                const fileNames =
                  trigger?.role === "user"
                    ? (trigger.attachments?.map((attachment) => attachment.name) ??
                      trigger.fileNames)
                    : undefined;
                return (
                  <AiExplainabilityProvider
                    key={m.renderKey ?? m.id}
                    value={{
                      scheduleSourceCount: m.sources?.length,
                      webSourceCount: m.webSources?.length,
                      fileNames,
                      model: m.model,
                      route: m.route,
                      memoryUsed: m.memoryUsed,
                    }}
                  >
                    <ChatMessageViewport
                      active={Boolean(m.streaming || index === messages.length - 1)}
                    >
                      <ChatMessageItem
                        message={m}
                        usedPrompts={usedPrompts}
                        pending={pending}
                        lastRequestMessageId={lastRequest?.messageId}
                        reduceMotion={shouldReduceMotion}
                        onRetry={retry}
                        isLast={index === messages.length - 1}
                        onRepairDiagram={repairDiagram}
                        onOpenSideChat={openBtw}
                        onSend={(text) => void send(text)}
                        onCancel={cancelStream}
                        onOpenPanel={setActiveArtifact}
                        onRespondToAction={(messageId, decisions) =>
                          respondToAction({ messageId, decisions })
                        }
                      />
                    </ChatMessageViewport>
                  </AiExplainabilityProvider>
                );
              })}
              {completedQuestions?.scope === getChatDraftScope() && (
                <ChatQuestionAnswerSummary answers={completedQuestions.answers} />
              )}
            </div>
          </div>
          <ChatExplainGutter
            messages={messages}
            scrollRef={scrollRef}
            contentRef={contentRef}
            disabled={rightPanelVisible || viewportMode !== "wide"}
            shift={explainShift}
            onShiftChange={setExplainShift}
          />
          {!atBottom && (
            <UnstyledButton
              type="button"
              onClick={() => scrollToBottom()}
              data-hit
              aria-label={t("bot.scrollBottom")}
              title={t("bot.scrollBottom")}
              className="absolute bottom-24 left-1/2 z-10 flex size-11 -translate-x-1/2 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-popover transition-opacity hover:opacity-90"
            >
              <ArrowDown className="size-5" aria-hidden />
            </UnstyledButton>
          )}
          {activeQuestion && (
            <div className="mx-auto w-full max-w-3xl px-4 pb-24" data-dock>
              <ChatAskUserQuestion
                questions={activeQuestion.questions}
                disabled={pending}
                pinned={activeQuestion.pinned}
                onSubmit={async (answers) => {
                  const scope = getChatDraftScope();
                  const sent = await respondToAskUserQuestion(answers);
                  if (sent && scope === getChatDraftScope())
                    setCompletedQuestions({ scope, answers });
                  return sent;
                }}
                onPin={() => pinActiveQuestion(!activeQuestion.pinned)}
                onClose={() => void closeActiveQuestion()}
              />
            </div>
          )}
          {!incognito ? <ChatModeBar conversationId={conversationId} streaming={pending} /> : null}
          {!incognito ? <ChatGoalBar conversationId={conversationId} streaming={pending} onContinue={send} /> : null}
          {!incognito ? <ChatTodoProgress conversationId={conversationId} streaming={chatStreaming} /> : null}
          <ChatComposer
            streaming={pending}
            awaitingAnswer={Boolean(activeQuestion) && !activeQuestion?.pinned}
            canStop={chatStreaming}
            onStop={cancelStream}
            attachments={attachments}
            prefill={prefill}
            onSend={send}
            onSideChat={() => openBtw()}
            onCompact={runCompact}
            onModel={runModel}
            onLearn={runLearn}
            onGoal={runGoal}
            onBackground={runBackground}
            onMode={incognito ? undefined : runMode}
            pluginCommands={pluginCommands}
          />
        </>
      )}
      <ChatSideChatHost
        conversationId={incognito ? null : conversationId}
        userName={userName}
        onFocusMainComposer={focusComposer}
      />
    </div>
  );
  return (
    <>
      <ChatArchiveDialog open={archiveOpen} onOpenChange={setArchiveOpen} />
      <div className="flex h-full min-h-0 w-full flex-col">
      <AppToolbar title="Chat" actions={<ChatFileChanges conversationId={conversationId} pending={pending} />} />
      <ChatDropZone className={`relative min-h-0 w-full flex-1 overflow-hidden bg-background flex flex-col ${!historyPanelVisible ? "pl-12" : ""}`}>
        <SetupBanner />
        {!historyPanelVisible && (
          <div
            className="absolute bottom-0 left-0 top-0 z-40 flex w-12 flex-col items-center border-r border-border bg-surface/80 pt-3 backdrop-blur-sm"
            onMouseEnter={viewportMode === "wide" ? openSidebarPeek : undefined}
            onMouseLeave={viewportMode === "wide" ? scheduleCloseSidebarPeek : undefined}
          >
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <UnstyledButton
                    type="button"
                    onClick={openSidebar}
                    onMouseEnter={viewportMode === "wide" ? openSidebarPeek : undefined}
                    onMouseLeave={viewportMode === "wide" ? scheduleCloseSidebarPeek : undefined}
                    aria-label={t("bot.history")}
                    className="flex size-10 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <PanelLeftOpen className="size-4" aria-hidden="true" />
                  </UnstyledButton>
                </TooltipTrigger>
                <TooltipContent>{t("bot.history")}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        )}
        {!isLanding && !rightPanelVisible && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <UnstyledButton
                  type="button"
                  onClick={openFiles}
                  onMouseEnter={viewportMode === "wide" ? openFilesPeek : undefined}
                  onMouseLeave={viewportMode === "wide" ? scheduleCloseFilesPeek : undefined}
                  aria-label={t("bot.filesToggle")}
                  data-files-toggle=""
                  className="absolute right-4 top-4 z-40 flex size-10 items-center justify-center rounded-lg border border-border bg-surface text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-standard) hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <PanelRightOpen className="size-4" aria-hidden="true" />
                </UnstyledButton>
              </TooltipTrigger>
              <TooltipContent>{t("bot.filesToggle")}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
        {viewportMode === "wide" ? (
          <div className="relative z-10 flex-1 min-h-0 overflow-hidden">
            <div
              className="h-full transition-[padding] duration-(--duration-base) ease-(--ease-standard)"
              style={centerPadding}
            >
              {centerColumn}
            </div>
            {historyPanelVisible && (
              <motion.div
                initial={shouldReduceMotion ? false : { opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { duration: 0.25, ease: [0.22, 1, 0.36, 1] }
                }
                onMouseEnter={openSidebarPeek}
                onMouseLeave={scheduleCloseSidebarPeek}
                style={{ width: historyWidth }}
                className="absolute inset-y-0 left-0 z-20 max-w-[45%]"
              >
                <ChatHistorySidebar
                  modal={false}
                  pinned={sidebarOpen}
                  onClose={toggleSidebarLock}
                  onOpenSearch={() => setSearchModalOpen(true)}
                  className="h-full"
                />
                <PanelResizeHandle
                  side="right"
                  width={historyWidth}
                  onChange={setHistoryWidth}
                  label={t("bot.history")}
                />
              </motion.div>
            )}
            {rightPanelVisible && (
              <motion.div
                key={
                  previewFile
                    ? "file-preview-panel"
                    : rightPanelIsArtifact
                      ? "artifact-viewer-panel"
                      : "files-panel"
                }
                initial={shouldReduceMotion ? false : { opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { duration: 0.25, ease: [0.22, 1, 0.36, 1] }
                }
                onMouseEnter={openFilesPeek}
                onMouseLeave={scheduleCloseFilesPeek}
                style={{ width: rightPanelWidth }}
                className="absolute inset-y-0 right-0 z-20 max-w-[50%] p-2"
              >
                {previewFile ? (
                  <ChatFilePreviewPanel
                    modal={false}
                    file={previewFile}
                    onClose={closeFilePreview}
                    onReupload={reuploadFile}
                  />
                ) : activeArtifactId ? (
                  <ChatArtifactPanel
                    modal={false}
                    entries={artifactEntries}
                    activeId={activeArtifactId}
                    onClose={() => setActiveArtifact(null)}
                    onNavigate={(id) => {
                      const entry = artifactEntries.find((e) => e.id === id);
                      if (entry) setActiveArtifact(entry.artifact);
                    }}
                    onSend={(text) => void send(text)}
                    onJumpToMessage={jumpToArtifactMessage}
                  />
                ) : (
                  <ChatFilesPanel
                    modal={false}
                    pinned={filesOpen}
                    messages={messages}
                    entries={artifactEntries}
                    onClose={toggleFilesLock}
                    onOpenArtifact={(id) => {
                      const entry = artifactEntries.find((e) => e.id === id);
                      if (entry) setActiveArtifact(entry.artifact);
                    }}
                    onJumpToMessage={jumpToArtifactMessage}
                  />
                )}
                {rightPanelIsArtifact && (
                  <PanelResizeHandle
                    side="left"
                    width={artifactWidth}
                    onChange={setArtifactWidth}
                    label={t("bot.artifactClose")}
                  />
                )}
              </motion.div>
            )}
          </div>
        ) : viewportMode === "medium" ? (
          <div className="relative z-10 flex flex-1 min-h-0">
            {centerColumn}
            <AnimatePresence>
              {sidebarOpen && (
                <motion.div
                  key="medium-sidebar-backdrop"
                  initial={shouldReduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
                  className="absolute inset-0 z-40 bg-[var(--overlay)] backdrop-blur-[1px]"
                  onClick={() => setSidebarOpen(false)}
                />
              )}
            </AnimatePresence>
            <AnimatePresence>
              {sidebarOpen && (
                <motion.div
                  key="medium-sidebar-panel"
                  initial={shouldReduceMotion ? false : { x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
                  }
                  className="absolute inset-y-0 left-0 z-50 w-[min(22rem,85vw)]"
                >
                  <ChatHistorySidebar
                    modal
                    onClose={() => setSidebarOpen(false)}
                    onOpenSearch={() => setSearchModalOpen(true)}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            <AnimatePresence>
              {(activeArtifactId || filesOpen || previewFile) && (
                <motion.div
                  key="medium-right-backdrop"
                  initial={shouldReduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
                  className="absolute inset-0 z-40 bg-[var(--overlay)] backdrop-blur-[1px]"
                  onClick={closeRightPanel}
                />
              )}
            </AnimatePresence>
            <AnimatePresence>
              {(activeArtifactId || filesOpen || previewFile) && (
                <motion.div
                  key="medium-artifact-files-panel"
                  initial={shouldReduceMotion ? false : { x: "100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "100%" }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
                  }
                  className="absolute inset-y-0 right-0 z-50 w-[44rem] max-w-[78vw] border-l border-border bg-background p-2 shadow-popover"
                >
                  {previewFile ? (
                    <ChatFilePreviewPanel
                      modal
                      file={previewFile}
                      onClose={closeFilePreview}
                      onReupload={reuploadFile}
                    />
                  ) : activeArtifactId ? (
                    <ChatArtifactPanel
                      modal
                      entries={artifactEntries}
                      activeId={activeArtifactId}
                      onClose={() => setActiveArtifact(null)}
                      onNavigate={(id) => {
                        const entry = artifactEntries.find((e) => e.id === id);
                        if (entry) setActiveArtifact(entry.artifact);
                      }}
                      onSend={(text) => void send(text)}
                      onJumpToMessage={jumpToArtifactMessage}
                    />
                  ) : (
                    <ChatFilesPanel
                      modal
                      messages={messages}
                      entries={artifactEntries}
                      onClose={closeFilesCompletely}
                      onOpenArtifact={(id) => {
                        const entry = artifactEntries.find((e) => e.id === id);
                        if (entry) setActiveArtifact(entry.artifact);
                      }}
                      onJumpToMessage={jumpToArtifactMessage}
                    />
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          <>
            <AnimatePresence>
              {sidebarOpen && (
                <motion.div
                  key="mobile-sidebar-backdrop"
                  initial={shouldReduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: shouldReduceMotion ? 0 : 0.2 }}
                  className="absolute inset-0 z-40 bg-[var(--overlay)] backdrop-blur-sm"
                  onClick={() => setSidebarOpen(false)}
                />
              )}
            </AnimatePresence>
            <AnimatePresence>
              {sidebarOpen && (
                <motion.div
                  key="mobile-sidebar-panel"
                  initial={shouldReduceMotion ? false : { x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
                  }
                  className="absolute inset-y-0 left-0 z-50 w-[min(22rem,85vw)]"
                >
                  <ChatHistorySidebar
                    modal
                    onClose={() => setSidebarOpen(false)}
                    onOpenSearch={() => setSearchModalOpen(true)}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            <div className="relative z-10 flex flex-1 min-h-0">
              {centerColumn}
              <AnimatePresence>
                {(activeArtifactId || filesOpen || previewFile) && (
                  <motion.div
                    key="mobile-artifact-files-panel"
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 24 }}
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
                    }
                    className="absolute inset-0 z-(--z-panel) bg-background p-2"
                  >
                    {previewFile ? (
                      <ChatFilePreviewPanel
                        modal
                        file={previewFile}
                        onClose={closeFilePreview}
                        onReupload={reuploadFile}
                      />
                    ) : activeArtifactId ? (
                      <ChatArtifactPanel
                        modal
                        entries={artifactEntries}
                        activeId={activeArtifactId}
                        onClose={() => setActiveArtifact(null)}
                        onNavigate={(id) => {
                          const entry = artifactEntries.find((e) => e.id === id);
                          if (entry) setActiveArtifact(entry.artifact);
                        }}
                        onSend={(text) => void send(text)}
                        onJumpToMessage={jumpToArtifactMessage}
                      />
                    ) : (
                      <ChatFilesPanel
                        modal
                        messages={messages}
                        entries={artifactEntries}
                        onClose={() => setFilesOpen(false)}
                        onOpenArtifact={(id) => {
                          const entry = artifactEntries.find((e) => e.id === id);
                          if (entry) setActiveArtifact(entry.artifact);
                        }}
                        onJumpToMessage={jumpToArtifactMessage}
                      />
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </>
        )}
      </ChatDropZone>
      </div>
      <ChatHistorySearchModal open={searchModalOpen} onOpenChange={setSearchModalOpen} />
    </>
  );
}
