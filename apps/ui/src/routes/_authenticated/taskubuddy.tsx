import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, PanelLeftOpen, PanelRightOpen } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useTaskuChat } from "@/lib/use-tasku-chat";
import { collectUsedPrompts } from "@/lib/follow-up-chip-rules";
import { ChatMessageViewport } from "@/components/chat-message-viewport";
import { ChatMessageItem } from "@/components/chat-message-item";
import { AiExplainabilityProvider } from "@/components/ai-explain-popover";
import { ChatComposer } from "@/components/chat-composer";
import { ChatExplainGutter } from "@/components/chat-explain-gutter";
import { ChatSideChatHost } from "@/components/chat-side-chat";
import { useOpenSideChat } from "@/hooks/use-open-side-chat";
import { toast } from "sonner";
import { ChatResearchProgress } from "@/components/chat-research-progress";
import { researchSession } from "@/lib/research/session";
import { ChatDropZone } from "@/components/chat-dropzone";
import { ChatLandingState } from "@/components/chat-landing-state";
import { ChatHistorySidebar } from "@/components/chat-history-sidebar";
import { ChatHistorySearchModal } from "@/components/chat-history-search-modal";
import { ChatArchiveDialog, ChatArchiveBanner } from "@/components/chat-archive-dialog";
import { ShortcutHelpDialog } from "@/components/shortcut-help-dialog";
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

// Lebar panel (px). Panel melayang di atas kolom chat, jadi kolom chat hanya
// bergeser bila panel benar-benar menabrak konten (lihat centerPadding).
const HISTORY_WIDTH = { key: "tasku-bot-history-width", initial: 288, min: 256, max: 416 };
const ARTIFACT_WIDTH = { key: "tasku-bot-artifact-width", initial: 480, min: 384, max: 704 };
const FILES_PANEL_WIDTH = 352;
const CHAT_CONTENT_WIDTH = "48rem";

type ViewportMode = "mobile" | "medium" | "wide";

function getViewportMode(): ViewportMode {
  if (typeof window === "undefined") return "mobile";
  if (window.matchMedia("(min-width: 1280px)").matches) return "wide";
  if (window.matchMedia("(min-width: 768px)").matches) return "medium";
  return "mobile";
}

export const Route = createFileRoute("/_authenticated/taskubuddy")({
  head: () => ({
    meta: [
      { title: "TasKU Buddy — Chat AI & Cari Jadwal Kampus" },
      {
        name: "description",
        content:
          "Chat dengan TaskU Buddy: ketik !tugas, !lomba, atau !seminar untuk menarik detail jadwal kampus, atau tanya apa saja ke asisten AI.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:title", content: "TasKU Buddy — Chat AI & Cari Jadwal Kampus" },
      { name: "twitter:title", content: "TasKU Buddy — Chat AI & Cari Jadwal Kampus" },
      {
        name: "twitter:description",
        content: "Asisten chat TasKU Buddy untuk menemukan tugas, lomba, dan agenda kampus.",
      },
    ],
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
  const search = useSearch({ from: "/_authenticated/taskubuddy" }) as { q?: string };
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
    research,
    researchBusy,
    researchBlocked,
    chatStreaming,
    sendResearch,
    respondToAskUserQuestion,
    pinActiveQuestion,
    closeActiveQuestion,
    cancelStream,
    userName,
  } = useTaskuChat();
  const openSideChat = useOpenSideChat(conversationId, incognito);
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
  const [viewportMode, setViewportMode] = useState<ViewportMode>(getViewportMode);
  // Pergeseran kolom chat ke kiri (px) agar kartu Explain muat di kanan; dihitung ChatExplainGutter.
  const [explainShift, setExplainShift] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(() => getViewportMode() === "wide");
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
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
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
  const isLanding = messages.length === 0 && !chatStreaming && !research.job;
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
  }, []);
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
    const mediumQuery = window.matchMedia("(min-width: 768px)");
    const wideQuery = window.matchMedia("(min-width: 1280px)");
    const updateViewportMode = () => setViewportMode(getViewportMode());
    updateViewportMode();
    mediumQuery.addEventListener("change", updateViewportMode);
    wideQuery.addEventListener("change", updateViewportMode);
    return () => {
      mediumQuery.removeEventListener("change", updateViewportMode);
      wideQuery.removeEventListener("change", updateViewportMode);
    };
  }, []);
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
  useShortcut("mod+shift+o", () => startNewConversation(), {
    description: t("bot.shortcutNewConversation"),
  });
  useShortcut("mod+shift+a", () => setArchiveOpen(true), { description: t("bot.archiveTitle") });
  useShortcut("/", focusComposer, {
    description: t("bot.shortcutFocusComposer"),
  });
  useShortcut("mod+/", () => setShortcutHelpOpen(true), {
    description: t("bot.shortcutHelp"),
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
      {activeConversation?.archived && (
        <div className="shrink-0 px-4 pt-2">
          <ChatArchiveBanner conversation={activeConversation} />
        </div>
      )}
      {/* Pemulihan senyap berjalan di latar; banner hanya jaring pengaman setelah semua percobaan habis. */}
      {treeStale && treeRecoveryExhausted && conversationId && (
        <div
          className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 text-sm"
          role="alert"
        >
          <span>{t("bot.treeNeedsReload")}</span>
          <button
            type="button"
            className="btn-secondary min-h-10 px-3"
            disabled={treeBusy}
            onClick={() => void loadConversation(conversationId)}
          >
            {t("bot.treeReload")}
          </button>
        </div>
      )}
      {tree && !pending && !activeQuestion && messages.at(-1)?.role === "user" && (
        <p className="border-b border-border px-4 py-2 text-sm text-muted-foreground" role="status">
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
            className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6"
            onScroll={handleScroll}
          >
            <div
              ref={contentRef}
              style={{
                minHeight: turnMinHeight,
                transform: explainShift ? `translateX(-${explainShift}px)` : undefined,
              }}
              className="mx-auto max-w-3xl space-y-8 pt-4 pb-28 transition-transform duration-300 ease-out"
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
                    {m.id === research.job?.requestMessageId && (
                      <ChatResearchProgress
                        state={research}
                        onCancel={() => void researchSession.cancel()}
                        onRetry={() => void researchSession.retry()}
                      />
                    )}
                  </AiExplainabilityProvider>
                );
              })}
              {!messages.some((message) => message.id === research.job?.requestMessageId) && (
                <ChatResearchProgress
                  state={research}
                  onCancel={() => void researchSession.cancel()}
                  onRetry={() => void researchSession.retry()}
                />
              )}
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
            <button
              type="button"
              onClick={() => scrollToBottom()}
              aria-label={t("bot.scrollBottom")}
              title={t("bot.scrollBottom")}
              className="absolute bottom-24 left-1/2 z-10 flex size-11 -translate-x-1/2 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-[0_8px_20px_-6px_rgba(var(--accent-rgb),0.45)] transition-opacity hover:opacity-90"
            >
              <ArrowDown className="size-5" aria-hidden />
            </button>
          )}
          {activeQuestion && (
            <div className="mx-auto w-full max-w-3xl px-4 pb-24">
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
          <ChatComposer
            streaming={pending}
            awaitingAnswer={Boolean(activeQuestion) && !activeQuestion?.pinned}
            canStop={chatStreaming}
            onStop={cancelStream}
            attachments={attachments}
            prefill={prefill}
            onSend={research.selected ? sendResearch : send}
            researchAvailable={research.available}
            researchSelected={research.selected}
            researchJobId={research.job?.id}
            researchDisabled={researchBlocked || researchBusy}
            onResearchToggle={(selected) => researchSession.setSelected(selected)}
            onSideChat={() => openBtw()}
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
      <ChatDropZone className="relative h-full w-full overflow-hidden bg-background flex flex-col">
        {!historyPanelVisible && (
          <div
            className="fixed left-0 top-16 bottom-0 z-40 flex w-12 flex-col items-center border-r border-border bg-card/80 pt-3 shadow-sm backdrop-blur-sm"
            onMouseEnter={viewportMode === "wide" ? openSidebarPeek : undefined}
            onMouseLeave={viewportMode === "wide" ? scheduleCloseSidebarPeek : undefined}
          >
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={openSidebar}
                    onMouseEnter={viewportMode === "wide" ? openSidebarPeek : undefined}
                    onMouseLeave={viewportMode === "wide" ? scheduleCloseSidebarPeek : undefined}
                    aria-label={t("bot.history")}
                    className="flex size-10 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-sm transition-all duration-300 [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)] hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-90"
                  >
                    <PanelLeftOpen className="size-4" aria-hidden="true" />
                  </button>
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
                <button
                  type="button"
                  onClick={openFiles}
                  onMouseEnter={viewportMode === "wide" ? openFilesPeek : undefined}
                  onMouseLeave={viewportMode === "wide" ? scheduleCloseFilesPeek : undefined}
                  aria-label={t("bot.filesToggle")}
                  data-files-toggle=""
                  className="fixed top-20 right-4 z-40 flex size-10 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-sm transition-all duration-300 [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)] hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-90"
                >
                  <PanelRightOpen className="size-4" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent>{t("bot.filesToggle")}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
        {viewportMode === "wide" ? (
          <div className="relative z-10 flex-1 min-h-0 overflow-hidden">
            <div
              className="h-full transition-[padding] duration-300 ease-out"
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
                  className="absolute inset-y-0 right-0 z-50 w-[44rem] max-w-[78vw] border-l border-border bg-background p-2 shadow-2xl"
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
                    className="absolute inset-0 z-[60] bg-background p-2"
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
      <ChatHistorySearchModal open={searchModalOpen} onOpenChange={setSearchModalOpen} />
      <ShortcutHelpDialog open={shortcutHelpOpen} onOpenChange={setShortcutHelpOpen} />
    </>
  );
}
