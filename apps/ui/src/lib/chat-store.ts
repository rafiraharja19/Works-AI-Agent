import { ResponseOutlineGate } from "@/lib/chat/outline";
import { getPendingTreeQuestion } from "./chat/pending-question";
import { ANSWER_RETRY_DELAY_MS, ANSWER_RETRY_LIMIT, answerErrorRetryable, deliverAnswerWithRetry } from "./chat/answer-retry";
import { useSyncExternalStore } from "react";
import { prepareScopedEdit } from "./chat-foundation/edit";
import { publishArtifactDraft } from "./chat-foundation/artifact-draft";
import { matchesSession, sessionDestination, type SessionTicket } from "./chat-foundation/session";
import {
  referenceScope,
  readReferences,
  writeReferences,
  moveReferences,
  type ReferenceMap,
} from "./chat-foundation/references";
import { notify } from "@/lib/notify";
import { fetchSessionState, preferencesByMessage, turnRestoreByUserMessage } from "@/lib/session-state";
import { fetchLearned, LEARNED_RETRY_DELAYS_MS, parseLearned } from "@/lib/activity/learned";
import { applyReasoningFrame, type ReasoningState } from "@/lib/activity/reasoning";
import { appendToolOutput, cancelRunning, parseToolActivity, upsertToolActivity, type ToolActivityItem } from "@/lib/activity/model";
import type { GoalState } from "@/lib/activity/run-state";
import type { CardRule } from "./settings-api";
import { parseBackgroundUpdate, parseGoalUpdate, parseSubagentActivity, parseTodoItems, taskStatusPatch, upsertBackground, upsertSubagent } from "@/lib/activity/run-state";
import {
  isValidFinalFrame,
  snapshotVersion,
  MAX_KEPT_VERSIONS,
  type ResponseVersion,
} from "@/lib/stream-status";
import {
  applySegmentEvent,
  emptyAccumulator,
  flattenMarkdown,
  isValidSegment,
} from "@/lib/chat-segments";
import { parseExplainNotes, type ExplainNote } from "@/lib/explain-notes";
import { ApiError, apiJson } from "@/lib/api";
import { backgroundApi } from "@/lib/bg-command";
import {
  ChatBusyError,
  ChatUploadError,
  streamChat,
  AnswerRequestError,
  streamAskUserResponse,
  streamTaskEvents,
  findLiveChatTask,
  stopTask,
  sanitizeAskUserQuestions,
  CHAT_API_BASE,
  getAuthHeaders,
  submitActionResponse,
  type ActionDecisionInput,
  type AskUserQuestionAnswerInput,
  type AskUserQuestionItem,
  type RepairHint,
  type SseFrame,
  type UploadErrorCode,
} from "@/lib/chat-sse";
import { MAX_UPLOAD_REQUEST_BYTES, issueForFile, maxProcessBytes } from "@/lib/upload-limits";
import { detectKind } from "@/lib/compress";
import type { compressForChat } from "@/lib/chat-compress";
import { notifyAwaitingInput, notifyDesktop } from "@/lib/desktop-notify";
import {
  deleteAllConversations,
  createConversation,
  deleteConversation,
  deleteMessagesFrom,
  deletePendingToolCall,
  getLatestConversation,
  getConversation,
  getPendingToolCall,
  listConversations,
  CONVERSATION_LIST_LIMIT,
  listMessages,
  renameConversation,
  setConversationPinned,
  setConversationArchived,
  setAllConversationsArchived,
  ArchiveConflictError,
  setConversationUnread,
  downloadChatFile,
  type ConversationRow,
} from "@/lib/conversations";

export type {
  FileSuggestion,
  ChatAttachment,
  MessageAttachment,
  ChatMessage,
  EditAndResendResult,
  ActiveQuestion,
} from "./chat/types";
import type {
  ChatAttachment,
  MessageAttachment,
  ChatMessage,
  EditAndResendResult,
  ActiveQuestion,
  ChatState,
} from "./chat/types";
import { mapRow } from "./chat/persistence";
import { emitSteerUnused, markSteerStopped, settleSteer, takeUnusedSteer } from "./steer-store";
import { withLoadRetry } from "./chat/load-retry";
import {
  readConversationChat,
  activateTreeBranch,
  forkTreeConversation,
  treeOptIn,
  TreeUnavailableError,
  type LoadedChat,
} from "./chat/tree-api";
import { treePath } from "./chat/tree";
import { nextRecoveryDelay } from "./chat/tree-recovery";
import { takePendingModel } from "./pending-model";
import type { FileSuggestion } from "./chat/types";

let state: ChatState = {
  tree: null,
  treeBusy: false,
  treeStale: false,
  treeRecoveryExhausted: false,
  conversationId: null,
  activeConversation: null,
  archiveRevision: 0,
  messages: [],
  pending: false,
  open: false,
  attachments: [],
  fileReferences: [],
  prefill: null,
  lastRequest: null,
  activeQuestion: null,
  incognito: false,
  incognitoHistory: [],
  conversations: [],
  liveConversationIds: [],
  initialized: false,
  conversationsLoaded: false,
  conversationsComplete: false,
  openingConversationId: null,
};

const listeners = new Set<() => void>();
const deletedConversationIds = new Set<string>();
let conversationListRequestId = 0;
// N14b-49: perubahan per baris (Realtime/polling) tidak membuang hasil daftar penuh yang sedang dimuat; baris yang berubah
// sesudah permintaan dimulai digabungkan ke hasilnya. Hanya mutasi arsip/pulihkan/hapus yang mem-bump id permintaan.
let rowChangeSeq = 0;
let listRequestsInFlight = 0;
const rowChanges = new Map<string, { seq: number; row: ConversationRow | null }>();

function recordRowChange(id: string, row: ConversationRow | null) {
  if (listRequestsInFlight > 0) rowChanges.set(id, { seq: ++rowChangeSeq, row });
}

/** Terapkan perubahan baris yang terjadi sesudah `sinceSeq` ke daftar hasil permintaan. */
export function mergeRowChanges(rows: ConversationRow[], changes: ReadonlyMap<string, { seq: number; row: ConversationRow | null }>, sinceSeq: number): ConversationRow[] {
  let next = rows;
  let touched = false;
  for (const [id, change] of changes) {
    if (change.seq <= sinceSeq) continue;
    touched = true;
    const without = next.filter((conversation) => conversation.id !== id);
    if (!change.row || change.row.archived) {
      next = without;
      continue;
    }
    const old = next.find((conversation) => conversation.id === id);
    next = [{ ...old, ...change.row }, ...without];
  }
  return touched ? sortConversations(next) : next;
}
let treeReadId = 0;
let sessionEpoch = 0;
let editOperation: SessionTicket | null = null;
// Satu pengguna lokal: tidak ada pergantian akun, jadi penanda pemilik selalu sama.
const accountId = null;
let referenceSession = 0;
let activeReferenceScope = referenceScope(null, false, referenceSession);
let referenceScopes: ReferenceMap = new Map();

function selectReferenceScope(id: string | null, incognito: boolean) {
  // Lingkup sementara dibuang saat ditinggalkan. Run tersimpan menyimpan salinannya sendiri.
  if (!activeReferenceScope.startsWith("conversation:")) {
    const next = new Map(referenceScopes);
    next.delete(activeReferenceScope);
    referenceScopes = next;
  }
  activeReferenceScope = referenceScope(id, incognito, ++referenceSession);
  return readReferences(referenceScopes, activeReferenceScope);
}

function sessionTicket(): SessionTicket {
  return {
    epoch: sessionEpoch,
    destination: sessionDestination(state.conversationId, state.incognito),
  };
}

function isCurrent(ticket: SessionTicket) {
  return matchesSession(ticket, sessionTicket());
}

function setState(next: ChatState) {
  if (next.incognito || next.tree?.conversationId !== next.conversationId)
    next = { ...next, tree: null };
  if (next.conversationId !== state.conversationId || next.incognito !== state.incognito)
    next = { ...next, treeBusy: false, treeStale: Boolean(next.tree && next.treeStale) };
  if (next.activeConversation?.id !== next.conversationId) {
    next = {
      ...next,
      activeConversation: next.conversations.find((row) => row.id === next.conversationId) ?? null,
    };
  }
  if (
    next.treeRecoveryExhausted &&
    (!next.treeStale || next.conversationId !== state.conversationId)
  )
    next = { ...next, treeRecoveryExhausted: false };
  referenceScopes = writeReferences(referenceScopes, activeReferenceScope, next.fileReferences);
  state = next;
  syncTreeRecovery(next);
  listeners.forEach((listener) => listener());
  syncLiveConversationIds();
  maybeMarkViewedRead();
}

let treeRecovery: { conversationId: string; attempt: number; timer: ReturnType<typeof setTimeout> } | null = null;

/** Mulai/hentikan pemulihan senyap sesuai `treeStale`; dipanggil dari setiap `setState`. */
function syncTreeRecovery(next: ChatState) {
  const wanted = next.treeStale && !next.treeRecoveryExhausted ? next.conversationId : null;
  if (treeRecovery && treeRecovery.conversationId !== wanted) {
    clearTimeout(treeRecovery.timer);
    treeRecovery = null;
  }
  if (wanted && !treeRecovery) scheduleTreeRecovery(wanted, 0);
}

function scheduleTreeRecovery(conversationId: string, attempt: number) {
  const delay = nextRecoveryDelay(attempt);
  if (delay === null) {
    treeRecovery = null;
    if (state.conversationId === conversationId && state.treeStale) {
      setState({ ...state, treeRecoveryExhausted: true });
      notify.error("Could not load the branch. Try again.");
    }
    return;
  }
  const entry = {
    conversationId,
    attempt,
    timer: setTimeout(() => {
      void (async () => {
        const ok = await recoverStaleTree(conversationId);
        if (treeRecovery !== entry) return;
        if (ok) treeRecovery = null;
        else scheduleTreeRecovery(conversationId, attempt + 1);
      })();
    }, delay),
  };
  treeRecovery = entry;
}

/** Baca ulang cabang tanpa banner/toast; true bila pulih (atau sudah tidak perlu). */
async function recoverStaleTree(conversationId: string): Promise<boolean> {
  if (state.conversationId !== conversationId || !state.treeStale) return true;
  if (state.pending || state.treeBusy || state.incognito) return false;
  const ticket = sessionTicket();
  const readId = ++treeReadId;
  try {
    const loaded = await readConversationChat(conversationId);
    if (!loaded.tree) return false;
    const restored = await withRestoredQuestion(conversationId, loaded.messages, loaded.tree);
    if (restored.treeStale) return false;
    if (
      readId !== treeReadId ||
      !isCurrent(ticket) ||
      state.conversationId !== conversationId ||
      state.pending ||
      state.treeBusy
    )
      return false;
    setState({
      ...state,
      messages: restored.messages,
      tree: loaded.tree,
      activeQuestion: restored.activeQuestion,
      treeStale: false,
      lastRequest: null,
    });
    return true;
  } catch {
    return false;
  }
}

/** Daftar percakapan yang sedang menjawab, diturunkan dari `runs`; hanya menulis state bila berubah. */
function syncLiveConversationIds() {
  const ids: string[] = [];
  for (const run of runs.values()) {
    if (run.incognito || run.finalized) continue;
    const id = run.attached ? state.conversationId : run.conversationId;
    if (id && !ids.includes(id)) ids.push(id);
  }
  ids.sort();
  const current = state.liveConversationIds;
  if (ids.length === current.length && ids.every((id, index) => id === current[index])) return;
  state = { ...state, liveConversationIds: ids };
  listeners.forEach((listener) => listener());
}

const markingRead = new Set<string>();

/**
 * Percakapan yang sedang tampil dianggap dibaca: `unread` (hijau menyala terus) dihapus, secara optimistic lalu ke
 * server. Tab yang tersembunyi tidak dihitung "dilihat" (dicoba lagi saat tab kembali terlihat).
 */
function maybeMarkViewedRead() {
  const id = state.conversationId;
  if (!id || markingRead.has(id)) return;
  if (typeof document !== "undefined" && document.hidden) return;
  const row = state.conversations.find((conversation) => conversation.id === id);
  if (!row?.unread) return;
  markingRead.add(id);
  setState({
    ...state,
    conversations: state.conversations.map((conversation) =>
      conversation.id === id ? { ...conversation, unread: false } : conversation,
    ),
  });
  void setConversationUnread(id, false)
    .catch(() => {
      // Gagal menulis: lampu tetap dianggap dibaca di sesi ini; sinkron berikutnya memperbaikinya.
    })
    .finally(() => markingRead.delete(id));
}

/**
 * Bagian state yang milik SATU percakapan. Stream (run) menulis ke sini lewat `applySlice`:
 * bila percakapannya sedang tampil (attached) ditulis ke `state`; bila pengguna sudah pindah ke percakapan lain
 * (detached) ditulis ke `run.slice` sehingga stream tetap hidup tanpa mengotori percakapan yang tampil.
 */
type ConvSlice = Pick<
  ChatState,
  | "conversationId"
  | "messages"
  | "pending"
  | "activeQuestion"
  | "lastRequest"
  | "fileReferences"
  | "tree"
>;

type ChatRun = {
  id: string;
  referenceScope: string;
  revoked?: boolean;
  controller: AbortController;
  /** Id tugas di backend (header X-Task-Id); dipakai untuk stop sungguhan. */
  taskId?: string;
  /** true = percakapan stream ini sedang tampil; state global adalah slice-nya. */
  attached: boolean;
  /** Incognito tidak punya riwayat untuk dibuka kembali: pindah tampilan membatalkannya, tidak melepasnya. */
  incognito: boolean;
  /** null untuk percakapan baru sampai backend melaporkan id-nya (frame pertama). */
  conversationId: string | null;
  slice: ConvSlice | null;
  /** Jawaban final sudah selesai; run hanya membaca metadata di ekor. */
  finalized?: boolean;
  finalMessageId?: string;
  tailTimer?: ReturnType<typeof setTimeout>;
};

const runs = new Map<string, ChatRun>();

function pickSlice(source: ChatState): ConvSlice {
  return {
    tree: source.tree,
    conversationId: source.conversationId,
    messages: source.messages,
    pending: source.pending,
    activeQuestion: source.activeQuestion,
    lastRequest: source.lastRequest,
    fileReferences: source.fileReferences,
  };
}

/** O-C (ADR 17.8): batas stream chat serentak (satu per percakapan; side chat dihitung terpisah). */
export const MAX_CONCURRENT_STREAMS = 4;

/** Jumlah stream chat yang masih menjawab (belum final), tampil maupun di latar. */
export function liveStreamCount(): number {
  let count = 0;
  for (const run of runs.values()) if (!run.finalized) count += 1;
  return count;
}

/** Runtime satu percakapan: slice-nya (transkrip, giliran, pertanyaan, tree) ditambah apakah streamnya hidup. */
export type ConversationRuntime = ConvSlice & { live: boolean; shown: boolean };

const EMPTY_RUNTIME: ConversationRuntime = {
  conversationId: null, messages: [], pending: false, activeQuestion: null, lastRequest: null, fileReferences: [], tree: null, live: false, shown: false,
};
const runtimeViews = new WeakMap<object, ConversationRuntime>();

/**
 * Pandangan runtime untuk percakapan mana pun: yang sedang tampil membaca `state`, yang streamnya terlepas membaca
 * `run.slice`. Referensi stabil selama sumbernya tidak berubah (aman untuk useSyncExternalStore).
 */
export function getConversationRuntime(conversationId: string | null): ConversationRuntime {
  if (!conversationId) return EMPTY_RUNTIME;
  let source: object;
  let shown = false;
  let slice: ConvSlice;
  if (state.conversationId === conversationId) {
    source = state;
    shown = true;
    slice = pickSlice(state);
  } else {
    const run = detachedRunFor(conversationId);
    if (!run?.slice) return EMPTY_RUNTIME;
    source = run.slice;
    slice = run.slice;
  }
  const cached = runtimeViews.get(source);
  if (cached) return cached;
  const live = liveRunFor(conversationId) !== undefined;
  const view = { ...slice, live, shown };
  runtimeViews.set(source, view);
  return view;
}

function liveRunFor(conversationId: string): ChatRun | undefined {
  for (const run of runs.values()) if (!run.finalized && sliceOfConversationId(run) === conversationId) return run;
  return undefined;
}

function sliceOf(run: ChatRun): ConvSlice {
  return run.attached || !run.slice ? pickSlice(state) : run.slice;
}

function applySlice(run: ChatRun, patch: Partial<ConvSlice>) {
  if (run.revoked) return;
  if (patch.conversationId && !run.incognito) {
    const key = referenceScope(patch.conversationId, false, 0);
    referenceScopes = writeReferences(
      referenceScopes,
      run.referenceScope,
      sliceOf(run).fileReferences,
    );
    referenceScopes = moveReferences(referenceScopes, run.referenceScope, key);
    run.referenceScope = key;
    if (run.attached) activeReferenceScope = key;
  }
  if (patch.fileReferences && (!run.incognito || run.attached)) {
    referenceScopes = writeReferences(referenceScopes, run.referenceScope, patch.fileReferences);
  }
  if (run.attached || !run.slice) setState({ ...state, ...patch });
  else {
    run.slice = { ...run.slice, ...patch };
    // Pembaca runtime percakapan lain (useConversationRuntime) perlu tahu; snapshot useChatStore tidak berubah, jadi tanpa render ulang.
    listeners.forEach((listener) => listener());
  }
}

function patchRunMessage(run: ChatRun, id: string, patch: Partial<ChatMessage>) {
  applySlice(run, {
    messages: sliceOf(run).messages.map((message) =>
      message.id === id ? { ...message, ...patch } : message,
    ),
  });
}

/**
 * Frame keadaan giliran (14b.9a): todo/goal/background menempel di pesan bot; `task_status` menutup giliran yang tidak selesai
 * normal. Mengembalikan "ended" bila giliran berakhir (pemanggil keluar dari loop), "handled" bila frame ini dikonsumsi, atau
 * `null` bila bukan frame keadaan.
 */
function applyRunStateFrame(run: ChatRun, messageId: string, frame: SseFrame, startedAt: number): "ended" | "handled" | null {
  const current = sliceOf(run).messages.find((message) => message.id === messageId);
  if (frame.type === "tool_activity" && frame.kind === "steer") settleSteer(sliceOfConversationId(run), frame.id); // 14c-6: catatan sudah disisipkan; frame lanjut ke daftar aktivitas
  if (frame.type === "steer_unused") {
    emitSteerUnused(takeUnusedSteer(sliceOfConversationId(run), Array.isArray(frame.items) ? frame.items : []));
    return "handled";
  }
  if (frame.type === "todo_update") {
    const todos = parseTodoItems(frame.items);
    if (todos) patchRunMessage(run, messageId, { todos });
    return "handled";
  }
  if (frame.type === "goal_update") {
    const goal = parseGoalUpdate(frame);
    if (goal) patchRunMessage(run, messageId, { goal });
    return "handled";
  }
  if (frame.type === "background_update") {
    const task = parseBackgroundUpdate(frame);
    if (task) patchRunMessage(run, messageId, { background: upsertBackground(current?.background ?? [], task) });
    return "handled";
  }
  if (frame.type === "subagent_activity") {
    const sub = parseSubagentActivity(frame);
    if (sub) patchRunMessage(run, messageId, { subagents: upsertSubagent(current?.subagents ?? [], sub) });
    return "handled";
  }
  if (frame.type === "task_status") {
    const patch = taskStatusPatch(frame, current);
    markSteerStopped(sliceOfConversationId(run)); // 14c-6: server membuang catatan yang belum disisipkan
    patchRunMessage(run, messageId, patch);
    applySlice(run, { pending: false });
    return "ended";
  }
  return null;
}

function attachedRun(): ChatRun | undefined {
  for (const run of runs.values()) if (run.attached && !run.finalized) return run;
  return undefined;
}

function detachedRunFor(conversationId: string): ChatRun | undefined {
  for (const run of runs.values())
    if (!run.attached && !run.finalized && run.conversationId === conversationId) return run;
  return undefined;
}

/** Batas total ekor stream setelah jawaban final (catatan Explain dan pembaruan belajar). */
export const EXPLAIN_TAIL_TIMEOUT_MS = 20000;

function finishTail(run: ChatRun) {
  if (run.tailTimer) clearTimeout(run.tailTimer);
  run.tailTimer = undefined;
}

/** Isolasi snapshot SEBELUM abort: catch/finally ekor lama tidak boleh menulis ke run/tampilan baru. */
function abortFinalizedRuns() {
  for (const run of runs.values()) {
    if (!run.finalized) continue;
    finishTail(run);
    if (run.attached) {
      run.slice = pickSlice(state);
      run.attached = false;
    }
    runs.delete(run.id);
    run.controller.abort();
  }
  syncLiveConversationIds();
}

function startTail(run: ChatRun, messageId: string) {
  run.finalized = true;
  run.finalMessageId = messageId;
  run.tailTimer = setTimeout(() => run.controller.abort(), EXPLAIN_TAIL_TIMEOUT_MS);
}

/**
 * Dipanggil tepat sebelum tampilan diganti ke percakapan lain: stream yang sedang berjalan dilepas (tetap hidup)
 * dan state-nya disimpan. Incognito dibatalkan.
 */
function detachAttachedRun() {
  abortFinalizedRuns();
  const run = attachedRun();
  if (!run) return;
  run.slice = pickSlice(state);
  run.conversationId = run.slice.conversationId ?? run.conversationId;
  run.attached = false;
  if (run.incognito) run.controller.abort();
}

/** Pasang kembali stream yang terlepas ke tampilan: state percakapan itu (termasuk balasan parsial) dipulihkan. */
function reattachRun(run: ChatRun) {
  if (!run.slice) return;
  const slice = run.slice;
  run.slice = null;
  run.attached = true;
  selectReferenceScope(slice.conversationId, false);
  activeReferenceScope = run.referenceScope;
  setState({ ...state, ...slice, incognito: false, incognitoHistory: [] });
}

/** Batalkan semua stream yang terlepas (mis. pengguna meninggalkan /bot). Stream yang sedang tampil tidak disentuh. */
export function abortDetachedRuns() {
  for (const run of runs.values()) if (!run.attached) run.controller.abort();
}

function abortRunsForConversation(conversationId: string) {
  for (const run of runs.values()) {
    if (sliceOfConversationId(run) === conversationId) run.controller.abort();
  }
}

function sliceOfConversationId(run: ChatRun): string | null {
  return run.attached ? state.conversationId : run.conversationId;
}

function patchMessage(id: string, patch: Partial<ChatMessage>) {
  setState({
    ...state,
    messages: state.messages.map((message) =>
      message.id === id ? { ...message, ...patch } : message,
    ),
  });
}

/** Buang satu catatan Explain dari pesan di memori (setelah backend menghapusnya). */
export function removeExplainNote(messageId: string, noteId: string) {
  const message = state.messages.find((item) => item.id === messageId);
  if (message?.explainNotes) patchMessage(messageId, { explainNotes: message.explainNotes.filter((note) => note.id !== noteId) });
}

/** Tambah atau ganti satu catatan Explain di memori (setelah POST create/again berhasil); urut menurut blok. */
export function upsertExplainNote(messageId: string, note: ExplainNote) {
  const message = state.messages.find((item) => item.id === messageId);
  if (!message) return;
  const rest = (message.explainNotes ?? []).filter((item) => item.id !== note.id);
  patchMessage(messageId, { explainNotes: [...rest, note].sort((a, b) => a.blockIndex - b.blockIndex) });
}

/**
 * N14b-18: stream menutup dengan fase `judging`; hasil hakim (continue/done/stopped) terjadi sesudahnya dan hanya sampai lewat
 * polling `GET …/goal`. Pesan terakhir yang memuat tujuan disamakan dengannya supaya pembatas di Agentic Activity tidak macet.
 */
export function syncGoalPhase(conversationId: string, goal: GoalState) {
  if (state.conversationId !== conversationId) return;
  let at = -1;
  for (let i = state.messages.length - 1; i >= 0; i -= 1) {
    if (state.messages[i].goal) {
      at = i;
      break;
    }
  }
  if (at < 0) return;
  const current = state.messages[at].goal;
  if (current && current.phase === goal.phase && current.step === goal.step && current.maxSteps === goal.maxSteps && current.reason === goal.reason) return;
  setState({ ...state, messages: state.messages.map((message, index) => (index === at ? { ...message, goal } : message)) });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const serverSnapshot: ChatState = { ...state };

/**
 * Seed state yang hanya tersedia pada fixture dev. Tidak ada efek pada build
 * produksi sehingga tidak dapat menjadi jalur mutasi state pengguna.
 */
export function __devSeedChatState(partial: Partial<ChatState>) {
  if (!import.meta.env.DEV) return;
  setState({ ...state, ...partial });
}

/** Runtime per percakapan (ADR 17.3): komponen pane membaca percakapannya sendiri, bukan hanya yang aktif. */
export function useConversationRuntime(conversationId: string | null): ConversationRuntime {
  return useSyncExternalStore(
    subscribe,
    () => getConversationRuntime(conversationId),
    () => EMPTY_RUNTIME,
  );
}

export function useChatStore() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverSnapshot,
  );
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Jeda ask_user_question tersimpan di backend (pending_tool_calls), bukan di riwayat pesan. Saat percakapan dibuka
 * kembali (pindah percakapan / muat ulang) kartu pertanyaannya dipulihkan dari kolom `questions` di sana; balasan parsial sebelum jeda
 * tidak tersimpan, jadi bubble bot dibuat kosong berstatus "menunggu jawaban". Legacy hanya bila pesan terakhir
 * milik user; tree memverifikasi parent/path/leaf melalui metadata endpoint authenticated.
 */
async function withRestoredQuestion(
  conversationId: string,
  messages: ChatMessage[],
  tree: ChatState["tree"] = null,
): Promise<{
  messages: ChatMessage[];
  activeQuestion: ActiveQuestion | null;
  treeStale?: boolean;
}> {
  const last = messages[messages.length - 1];
  if (!tree && (!last || last.role !== "user")) return { messages, activeQuestion: null };
  // Percakapan yang jelas sudah selesai tidak punya pertanyaan tertunda: jangan bergantung pada endpoint backend.
  if (tree && listedAiStatus(conversationId) === "idle") return { messages, activeQuestion: null };
  try {
    const pending = tree ? await getPendingTreeQuestion(tree) : null;
    const row = tree ? pending : await getPendingToolCall(conversationId);
    if (!row || (!tree && "tool_name" in row && row.tool_name !== "ask_user_question"))
      return { messages, activeQuestion: null };
    // Kolom `questions` diisi backend (Phase 271); `state` tidak terbaca klien.
    const questions = sanitizeAskUserQuestions(row.questions);
    if (questions.length === 0) return { messages, activeQuestion: null };
    const botMessageId = uid();
    return {
      messages: [
        ...messages,
        {
          id: botMessageId,
          role: "bot",
          text: "",
          createdAt: Date.now(),
          streamStatus: "awaiting_input",
        },
      ],
      activeQuestion: {
        pendingId: row.id,
        conversationId,
        botMessageId,
        questions,
        pinned: false,
        ...(pending
          ? { treeParentId: pending.parentMessageId, treeExpectedLeafId: pending.expectedLeafId }
          : {}),
      },
    };
  } catch (error) {
    // Hanya ketidakcocokan cabang yang membuat pohon basi; endpoint tak tersedia cukup berarti tanpa kartu pertanyaan.
    const branchChanged =
      error instanceof Error && error.message === "Pending question branch changed";
    return { messages, activeQuestion: null, treeStale: Boolean(tree) && branchChanged };
  }
}

function listedAiStatus(conversationId: string): string | null {
  const row =
    state.conversations.find((item) => item.id === conversationId) ??
    (state.activeConversation?.id === conversationId ? state.activeConversation : null);
  return row?.ai_status ?? null;
}

/**
 * Mode pohon: pesan sudah tampil; status pertanyaan tertunda (backend lokal, bisa lambat saat baru dimulai) menyusul di
 * latar. Selama menunggu, `treeBusy` menahan kirim/cabang (gerbang yang sama dengan sebelumnya), tetapi pengguna
 * sudah bisa membaca percakapan dan berpindah. Hasil dibuang bila tujuan sudah berganti.
 */
async function restoreQuestionInBackground(conversationId: string, loaded: LoadedChat) {
  const ticket = sessionTicket();
  setState({ ...state, treeBusy: true });
  const restored = await withRestoredQuestion(conversationId, loaded.messages, loaded.tree);
  if (!isCurrent(ticket) || state.conversationId !== conversationId) return;
  const added = restored.messages.slice(loaded.messages.length);
  setState({
    ...state,
    treeBusy: false,
    treeStale: Boolean(restored.treeStale),
    activeQuestion: restored.activeQuestion,
    messages: added.length ? [...state.messages, ...added] : state.messages,
  });
}

/** Muat percakapan terakhir sekali saat /bot pertama dibuka. */
export async function initChat() {
  if (state.initialized) return;
  ++sessionEpoch;
  const ticket = sessionTicket();
  setState({ ...state, initialized: true });
  try {
    const latest = await withLoadRetry(getLatestConversation);
    if (!latest || !isCurrent(ticket)) return;
    const loaded = await withLoadRetry(() => readConversationChat(latest.id));
    if (!isCurrent(ticket)) return;
    const restored = loaded.tree
      ? { messages: loaded.messages, activeQuestion: null, treeStale: false }
      : await withRestoredQuestion(latest.id, loaded.messages, loaded.tree);
    // Pengguna sudah mulai mengetik/memilih percakapan lain selama memuat: jangan menimpanya.
    if (
      !isCurrent(ticket) ||
      state.incognito ||
      state.conversationId !== null ||
      state.messages.length > 0 ||
      attachedRun()
    )
      return;
    setState({
      ...state,
      conversationId: latest.id,
      tree: loaded.tree,
      treeStale: Boolean(restored.treeStale),
      activeConversation: latest,
      fileReferences: selectReferenceScope(latest.id, false),
      messages: restored.messages,
      activeQuestion: restored.activeQuestion,
    });
    if (loaded.tree) await restoreQuestionInBackground(latest.id, loaded);
    void restoreSessionState(latest.id); // muat ulang aplikasi memulihkan percakapan terakhir lewat jalur ini, bukan loadConversation (L5.2b)
  } catch (error) {
    console.error("[chat] failed to load the last conversation", error);
    if (isCurrent(ticket)) notify.error("Could not load the conversation. Your current view is unchanged.");
  }
}

function sameConversationRow(a: ConversationRow | null, b: ConversationRow | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.updated_at === b.updated_at &&
    a.ai_status === b.ai_status &&
    a.unread === b.unread &&
    a.pinned === b.pinned &&
    a.archived === b.archived &&
    a.active_leaf_id === b.active_leaf_id
  );
}

function sameConversationList(a: ConversationRow[], b: ConversationRow[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (!sameConversationRow(a[i]!, b[i]!)) return false;
  }
  return true;
}

export async function refreshConversationList() {
  const requestId = ++conversationListRequestId;
  const startSeq = rowChangeSeq;
  const ticket = sessionTicket();
  listRequestsInFlight += 1;
  try {
    const fetched = await listConversations();
    const rows = mergeRowChanges(fetched, rowChanges, startSeq);
    // Daftar riwayat bersifat global: hanya permintaan yang lebih baru yang membuatnya basi. Tiket sesi (tujuan percakapan
    // aktif) tidak dipakai di sini; kalau dipakai, initChat yang memilih percakapan terakhir saat daftar masih dimuat
    // membuang hasilnya dan sidebar tetap kosong sampai polling berikutnya (S2-7).
    if (requestId !== conversationListRequestId) return;
    const nextConversations = rows.filter((conversation) => !deletedConversationIds.has(conversation.id));
    const complete = fetched.length < CONVERSATION_LIST_LIMIT;
    if (
      !state.conversationsLoaded ||
      state.conversationsComplete !== complete ||
      !sameConversationList(state.conversations, nextConversations)
    ) {
      setState({
        ...state,
        conversations: nextConversations,
        conversationsLoaded: true,
        conversationsComplete: complete,
      });
    }
    const activeId = state.conversationId;
    if (activeId) {
      const metadata = await getConversation(activeId);
      if (
        requestId !== conversationListRequestId ||
        !isCurrent(ticket) ||
        state.conversationId !== activeId
      )
        return;
      if (!sameConversationRow(state.activeConversation, metadata)) {
        setState({ ...state, activeConversation: metadata });
      }
    }
  } catch {
    // Sidebar riwayat boleh kosong jika metadata tidak dapat dimuat.
    if (requestId === conversationListRequestId && !state.conversationsLoaded) setState({ ...state, conversationsLoaded: true });
  } finally {
    if (--listRequestsInFlight === 0) rowChanges.clear();
  }
}

function sortConversations(list: ConversationRow[]): ConversationRow[] {
  return [...list].sort((a, b) =>
    a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0,
  );
}

/** Terapkan satu perubahan baris `conversations` dari Realtime (status AI, judul baru, percakapan baru/dihapus). */
export function applyConversationChange(payload: {
  eventType: string;
  new: Partial<ConversationRow> | Record<string, never>;
  old: Partial<ConversationRow> | Record<string, never>;
}) {
  if (payload.eventType === "DELETE") {
    const id = (payload.old as Partial<ConversationRow>).id;
    if (!id) return;
    recordRowChange(id, null);
    setState({
      ...state,
      conversations: state.conversations.filter((conversation) => conversation.id !== id),
      activeConversation: state.activeConversation?.id === id ? null : state.activeConversation,
      archiveRevision: state.archiveRevision + 1,
    });
    return;
  }
  const row = payload.new as ConversationRow;
  if (!row?.id || deletedConversationIds.has(row.id)) return;
  recordRowChange(row.id, row);
  const exists = state.conversations.some((conversation) => conversation.id === row.id);
  const next = exists
    ? state.conversations.map((conversation) =>
        conversation.id === row.id ? { ...conversation, ...row } : conversation,
      )
    : [row, ...state.conversations];
  setState({
    ...state,
    conversations: sortConversations(next.filter((item) => !item.archived)),
    activeConversation:
      state.conversationId === row.id
        ? { ...state.activeConversation, ...row }
        : state.activeConversation,
    archiveRevision: state.archiveRevision + 1,
  });
  if (
    state.tree?.conversationId === row.id &&
    ((row.active_leaf_id !== undefined && row.active_leaf_id !== state.tree.activeLeafId) ||
      row.ai_status === "awaiting_input")
  ) {
    if (
      state.activeQuestion &&
      row.active_leaf_id !== undefined &&
      row.active_leaf_id !== state.tree.activeLeafId &&
      !state.pending
    ) {
      const question = state.activeQuestion;
      setState({
        ...state,
        activeQuestion: null,
        treeStale: true,
        messages: state.messages.filter((message) => message.id !== question.botMessageId),
      });
    }
    void refreshTreeMessages(row.id);
  }
}

const STATUS_POLL_MS = 4000;
let statusSyncRefs = 0;
let statusSyncTeardown: (() => void) | null = null;

/**
 * Polling ringan backend lokal agar lampu status sidebar berubah tanpa muat ulang. Dihitung referensi: banyak pemanggil
 * berbagi satu timer; tab tersembunyi tidak melakukan polling.
 */
export function startConversationStatusSync(): () => void {
  statusSyncRefs += 1;
  if (statusSyncRefs === 1) {
    void refreshConversationList();
    const poll = async () => {
      if (document.hidden) return;
      void refreshConversationList();
      const activeId = state.conversationId;
      if (!activeId) return;
      try {
        const row = await getConversation(activeId);
        const current = state.activeConversation;
        if (
          row &&
          !deletedConversationIds.has(row.id) &&
          state.conversationId === activeId &&
          (!current ||
            current.updated_at !== row.updated_at ||
            current.ai_status !== row.ai_status ||
            current.active_leaf_id !== row.active_leaf_id)
        )
          applyConversationChange({ eventType: "UPDATE", new: row, old: {} });
      } catch {
        // backend sementara tidak terjangkau: coba lagi pada putaran berikutnya
      }
    };
    const timer = window.setInterval(() => void poll(), STATUS_POLL_MS);
    const onVisible = () => {
      if (!document.hidden) {
        maybeMarkViewedRead();
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    statusSyncTeardown = () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    statusSyncRefs -= 1;
    if (statusSyncRefs === 0) {
      statusSyncTeardown?.();
      statusSyncTeardown = null;
    }
  };
}

/**
 * Penjaga pindah percakapan (Phase 308, Side Chat belum di-pin). Mengembalikan false bila perpindahan harus ditunda; penjaga
 * memanggil `proceed` kembali setelah pengguna setuju. Hanya satu penjaga (didaftarkan host UI).
 */
type LeaveGuard = (targetConversationId: string | null, proceed: () => void) => boolean;
let leaveGuard: LeaveGuard | null = null;
export function setConversationLeaveGuard(guard: LeaveGuard | null) {
  leaveGuard = guard;
}

/** Mulai percakapan kosong baru; backend membuatnya saat pesan pertama dikirim. */
export function startNewConversation() {
  if (leaveGuard && !leaveGuard(null, () => startNewConversation())) return;
  ++sessionEpoch;
  versionCarry = null;
  detachAttachedRun();
  setState({
    ...state,
    conversationId: null,
    fileReferences: selectReferenceScope(null, state.incognito),
    attachments: [],
    prefill: null,
    messages: [],
    incognitoHistory: [],
    activeQuestion: null,
    pending: false,
    lastRequest: null,
  });
}

/** Reload the shown conversation's messages from the server without touching its run state (e.g. a side chat card was delivered). */
export async function refreshActiveConversationMessages(conversationId: string) {
  if (state.incognito || state.conversationId !== conversationId || state.pending || attachedRun()) return;
  const ticket = sessionTicket();
  try {
    const loaded = await readConversationChat(conversationId);
    if (!isCurrent(ticket) || state.conversationId !== conversationId || state.pending) return;
    setState({ ...state, tree: loaded.tree, messages: loaded.messages });
  } catch {
    /* the next history load picks the card up */
  }
}

export async function loadConversation(conversationId: string, focusMessageId?: string) {
  if (leaveGuard && !leaveGuard(conversationId, () => void loadConversation(conversationId, focusMessageId))) return;
  ++sessionEpoch;
  const ticket = sessionTicket();
  abortFinalizedRuns();
  // Sudah tampil dan sedang menjawab: memuat ulang dari DB akan menimpa balasan yang sedang mengalir.
  const showing = attachedRun();
  if (showing && !showing.incognito && state.conversationId === conversationId) {
    await refreshConversationList();
    return;
  }
  // Stream percakapan ini masih berjalan di latar (tetap hidup sejak pengguna pindah): pasang kembali, termasuk
  // balasan parsialnya, alih-alih memuat dari DB yang belum menyimpannya.
  const detached = detachedRunFor(conversationId);
  if (detached) {
    detachAttachedRun();
    reattachRun(detached);
    await refreshConversationList();
    return;
  }
  setState({ ...state, openingConversationId: conversationId });
  try {
    const [initialLoaded, metadata] = await withLoadRetry(() =>
      Promise.all([readConversationChat(conversationId), getConversation(conversationId)]),
    );
    let loaded = initialLoaded;
    if (!isCurrent(ticket)) return;
    if (
      focusMessageId &&
      loaded.tree &&
      loaded.tree.nodes.some((node) => node.id === focusMessageId) &&
      !loaded.messages.some((node) => node.id === focusMessageId)
    ) {
      await activateTreeBranch(conversationId, focusMessageId);
      if (!isCurrent(ticket)) return;
      loaded = await readConversationChat(conversationId);
      if (!isCurrent(ticket)) return;
    }
    const restored = loaded.tree
      ? { messages: loaded.messages, activeQuestion: null, treeStale: false }
      : await withRestoredQuestion(conversationId, loaded.messages, loaded.tree);
    if (!isCurrent(ticket)) return;
    if (deletedConversationIds.has(conversationId)) {
      setState({ ...state, openingConversationId: null });
      return;
    }
    detachAttachedRun();
    setState({
      ...state,
      openingConversationId: null,
      conversationId,
      tree: loaded.tree,
      treeStale: Boolean(restored.treeStale),
      treeBusy: false,
      activeConversation: metadata,
      incognito: false,
      fileReferences: selectReferenceScope(conversationId, false),
      attachments: [],
      prefill: null,
      messages: restored.messages,
      incognitoHistory: [],
      activeQuestion: restored.activeQuestion,
      pending: false,
      lastRequest: null,
    });
    if (loaded.tree) await restoreQuestionInBackground(conversationId, loaded);
    void reattachLiveTask(conversationId);
    void restoreSessionState(conversationId);
  } catch (error) {
    console.error("[chat] failed to load the conversation", { conversationId, error });
    if (isCurrent(ticket)) notify.error("Could not load the conversation. Your current view is unchanged.");
  } finally {
    // Semua jalan keluar (basi, dihapus, galat) melepas skeleton; jalan sukses sudah mengosongkannya.
    if (state.openingConversationId === conversationId) setState({ ...state, openingConversationId: null });
  }
}

/** Pulihkan preferensi tersimpan ke pesan bot (L5.2). Galat/kosong diabaikan: percakapan tetap bisa dipakai. */
async function restoreSessionState(conversationId: string) {
  const ticket = sessionTicket(); // sesudah setState percakapan, seperti reattachLiveTask
  const session = await fetchSessionState(conversationId).then((value) => value, () => null);
  const byMessage = session ? preferencesByMessage(session) : null;
  const byTurn = session ? turnRestoreByUserMessage(session) : null;
  if (!session || (!byMessage?.size && !byTurn?.size) || !isCurrent(ticket) || state.conversationId !== conversationId) return;
  setState({
    ...state,
    messages: state.messages.map((message, index) => {
      if (message.role !== "bot") return message;
      let next = message;
      const prefs = !message.savedPreferences?.length ? byMessage?.get(message.id) : undefined;
      if (prefs) next = { ...next, savedPreferences: prefs };
      // Baris delegasi/goal ditempel ke bot yang menjawab pesan pengguna bertanda (L5.2b); yang sudah ada dari stream tidak ditimpa.
      const turn = state.messages[index - 1]?.role === "user" ? byTurn?.get(state.messages[index - 1]!.id) : undefined;
      if (turn?.subagents && !message.subagents?.length) next = { ...next, subagents: turn.subagents };
      if (turn?.background && !message.background?.length) next = { ...next, background: turn.background };
      if (turn?.goal && !message.goal) next = { ...next, goal: turn.goal };
      return next;
    }),
  });
}

/**
 * Muat ulang halaman saat jawaban masih dibuat di backend: cari run chat hidup percakapan ini dan sambungkan dengan
 * `after=0` (seluruh log diputar ulang ke bubble bot baru). Hanya bila pesan terakhir adalah pesan pengguna: bila jawaban
 * sudah tersimpan, riwayat sudah memuatnya dan memutar ulang akan menggandakannya.
 */
async function reattachLiveTask(conversationId: string) {
  const last = state.messages[state.messages.length - 1];
  if (!last || last.role !== "user" || state.pending) return;
  const ticket = sessionTicket(); // sesudah setState percakapan: tiket sebelum memuat sudah tidak berlaku
  const live = await findLiveChatTask(conversationId);
  if (!live || !isCurrent(ticket) || state.conversationId !== conversationId || state.pending) return;
  for (const run of runs.values()) if (run.taskId === live.id) return;
  const botMessageId = uid();
  setState({
    ...state,
    pending: true,
    messages: [...state.messages, { id: botMessageId, role: "bot", text: "", createdAt: Date.now(), streaming: true, streamStatus: "generating" }],
  });
  await runResumeStream({
    botMessageId,
    errorText: "Sorry, the connection to the running answer was lost.",
    source: (hooks) => {
      hooks.onTaskId(live.id);
      return streamTaskEvents({ taskId: live.id, after: 0, signal: hooks.signal, onReconnecting: hooks.onReconnecting });
    },
  });
}

export async function renameConversationTitle(conversationId: string, title: string) {
  const ticket = sessionTicket();
  await renameConversation(conversationId, title);
  if (!isCurrent(ticket)) return;
  setState({
    ...state,
    conversations: state.conversations.map((conversation) =>
      conversation.id === conversationId ? { ...conversation, title } : conversation,
    ),
  });
}

export async function toggleConversationPinned(conversationId: string, pinned: boolean) {
  const ticket = sessionTicket();
  await setConversationPinned(conversationId, pinned);
  if (!isCurrent(ticket)) return;
  setState({
    ...state,
    conversations: state.conversations.map((conversation) =>
      conversation.id === conversationId ? { ...conversation, pinned } : conversation,
    ),
  });
}

/** Aditif: arsip tidak menyentuh pesan, run streaming atau lingkup referensi. */
export async function archiveConversation(
  conversation: ConversationRow,
  archived: boolean,
  undo = true,
): Promise<ConversationRow | null> {
  const owner = accountId;
  ++conversationListRequestId; // Respons daftar sebelum mutasi tidak boleh mengembalikan baris arsip.
  try {
    const row = await setConversationArchived(conversation, archived);
    if (owner !== accountId) return null;
    const current =
      state.conversationId === row.id
        ? state.activeConversation
        : state.conversations.find((item) => item.id === row.id);
    // Respons HTTP dapat tiba setelah Realtime dari tab lain: pertahankan versi terbaru.
    if (current && current.updated_at > row.updated_at) {
      void refreshConversationList();
      return null;
    }
    const next = state.conversations.filter((item) => item.id !== row.id);
    if (!row.archived) next.push(row);
    setState({
      ...state,
      conversations: sortConversations(next),
      activeConversation: state.conversationId === row.id ? row : state.activeConversation,
      archiveRevision: state.archiveRevision + 1,
    });
    if (undo)
      notify.undo(archived ? "Conversation archived." : "Conversation restored.", {
        id: `conversation-archive:${owner}:${row.id}`,
        duration: 8000,
        label: "Undo",
        onClick: () => {
          if (owner === accountId) void archiveConversation(row, !archived, false);
        },
      });
    return row;
  } catch (error) {
    if (owner === accountId) {
      notify.error(
        error instanceof ArchiveConflictError ? "The conversation has changed. Refresh before trying again." : "Archive change failed. Try again.",
      );
      setState({ ...state, archiveRevision: state.archiveRevision + 1 });
      void refreshConversationList();
    }
    return null;
  }
}

export async function archiveAllConversations(archived: boolean): Promise<number | null> {
  const owner = accountId;
  ++conversationListRequestId;
  try {
    const count = await setAllConversationsArchived(archived);
    if (owner !== accountId) return null;
    setState({ ...state, archiveRevision: state.archiveRevision + 1 });
    await refreshConversationList();
    return owner === accountId ? count : null;
  } catch {
    if (owner === accountId) notify.error("Archive change failed. Try again.");
    return null;
  }
}

export async function removeConversation(conversationId: string) {
  ++sessionEpoch;
  const ticket = sessionTicket();
  const owner = accountId;
  const previousConversations = state.conversations;
  abortRunsForConversation(conversationId);
  deletedConversationIds.add(conversationId);
  setState({
    ...state,
    conversations: state.conversations.filter((conversation) => conversation.id !== conversationId),
  });
  try {
    await deleteConversation(conversationId);
    if (owner === accountId) {
      const next = new Map(referenceScopes);
      next.delete(referenceScope(conversationId, false, 0));
      referenceScopes = next;
    }
    if (isCurrent(ticket) && state.conversationId === conversationId) {
      detachAttachedRun();
      setState({
        ...state,
        conversationId: null,
        fileReferences: selectReferenceScope(null, state.incognito),
        attachments: [],
        prefill: null,
        messages: [],
        activeQuestion: null,
        pending: false,
        lastRequest: null,
      });
    }
  } catch (error) {
    if (owner !== accountId) throw error;
    deletedConversationIds.delete(conversationId);
    if (!isCurrent(ticket)) {
      void refreshConversationList();
      throw error;
    }
    setState({
      ...state,
      conversations: previousConversations.filter(
        (conversation) => !deletedConversationIds.has(conversation.id),
      ),
    });
    void refreshConversationList();
    throw error;
  }
}

export async function removeAllConversations() {
  ++sessionEpoch;
  const ticket = sessionTicket();
  ++conversationListRequestId;
  for (const run of runs.values()) run.controller.abort();
  await deleteAllConversations();
  if (!isCurrent(ticket)) return;
  referenceScopes = new Map();
  detachAttachedRun();
  setState({
    ...state,
    conversations: [],
    conversationId: null,
    fileReferences: selectReferenceScope(null, state.incognito),
    attachments: [],
    prefill: null,
    messages: [],
    activeQuestion: null,
    pending: false,
    lastRequest: null,
  });
}

export function toggleIncognito(value: boolean) {
  ++sessionEpoch;
  versionCarry = null;
  detachAttachedRun();
  setState({
    ...state,
    incognito: value,
    conversationId: null,
    fileReferences: selectReferenceScope(null, value),
    attachments: [],
    prefill: null,
    messages: [],
    incognitoHistory: [],
    activeQuestion: null,
    pending: false,
    lastRequest: null,
  });
}

export function setChatOpen(open: boolean) {
  setState({ ...state, open });
}

export function addChatAttachment(attachment: ChatAttachment) {
  setState({ ...state, attachments: [...state.attachments, attachment] });
}

/**
 * Lampirkan file lalu kompres di latar (kebijakan `compressForChat`). Tile langsung muncul dengan status
 * "mengompres"; setelah selesai file diganti hasil kompres, atau disorot "terlalu besar" bila tetap > 10 MB.
 * Bila tile dihapus selagi mengompres, hasilnya dibuang.
 */
export function addCompressedChatAttachment(file: File) {
  const original = file;
  const kind = detectKind(file);
  const needsWork = kind === "image" || kind === "pdf";
  if (!needsWork) {
    addChatAttachment({
      file,
      url: null,
      name: file.name,
      issue: issueForFile(file),
      originalSize: file.size,
    });
    return;
  }
  addChatAttachment({
    file,
    url: null,
    name: file.name,
    compressing: true,
    originalSize: file.size,
  });
  void (async () => {
    let result: Awaited<ReturnType<typeof compressForChat>>;
    try {
      const { compressForChat } = await import("@/lib/chat-compress");
      result = await compressForChat(original);
    } catch {
      result = {
        file: original,
        ok: original.size <= maxProcessBytes(original),
        changed: false,
        note: "",
      };
    }
    setState({
      ...state,
      attachments: state.attachments.map((attachment) =>
        attachment.file === original
          ? {
              ...attachment,
              file: result.file,
              name: result.file.name,
              originalSize: original.size,
              compressing: false,
              issue: result.ok ? undefined : ("too_large" as const),
            }
          : attachment,
      ),
    });
  })();
}

export function chatAttachmentCount(): number {
  return state.attachments.length;
}

/** Total ukuran lampiran sekarang (setelah kompres selesai, ukuran hasil kompres). */
export function chatAttachmentBytes(): number {
  return state.attachments.reduce((sum, attachment) => sum + (attachment.file?.size ?? 0), 0);
}

const DEFAULT_UPLOAD_ERRORS: Record<UploadErrorCode, string> = {
  file_too_large: "This file is too large to process",
  too_many_files: "Too many files in one message",
  file_empty: "An empty file can't be sent",
  request_too_large: "The files in one message are too large in total",
};
let uploadErrorMessages = DEFAULT_UPLOAD_ERRORS;

/** Pesan penolakan unggahan sesuai bahasa aktif (diisi oleh useWorksChat). */
export function setUploadErrorMessages(messages: Record<UploadErrorCode, string>) {
  uploadErrorMessages = messages;
}

/**
 * Backend menolak unggahan: batalkan pesan yang baru ditambahkan dan pulihkan composer seperti
 * sebelum kirim (teks + lampiran tetap; file yang melanggar disorot) supaya pengguna bisa memperbaikinya.
 */
function rollbackRejectedUpload(
  run: ChatRun,
  params: { botMessageId: string; text: string; attachments: ChatAttachment[] },
  error: ChatUploadError | ChatBusyError,
) {
  const current = sliceOf(run);
  const request = current.lastRequest;
  const restored = params.attachments.map((attachment) => {
    const flagged =
      error instanceof ChatUploadError &&
      error.code === "file_too_large" &&
      ((error.filename !== undefined && attachment.name === error.filename) ||
        Boolean(attachment.file && attachment.file.size > maxProcessBytes(attachment.file)));
    return flagged ? { ...attachment, issue: "too_large" as const } : attachment;
  });
  applySlice(run, {
    messages: current.messages.filter(
      (message) => message.id !== params.botMessageId && message.id !== request?.userMessageId,
    ),
    fileReferences: request?.fileReferences ?? current.fileReferences,
    lastRequest: null,
    pending: false,
  });
  // Composer (lampiran + teks) hanya dipulihkan bila percakapan ini masih tampil.
  if (run.revoked) return;
  if (run.attached) setState({ ...state, attachments: restored, prefill: params.text || null });
  notify.error(error instanceof ChatBusyError ? error.message : uploadErrorMessages[error.code]);
}

/** Ganti berkas lampiran (hasil anotasi pin 34.9e); status masalah/kompresi dihitung ulang oleh pemakai bila perlu. */
export function replaceChatAttachment(index: number, file: File) {
  setState({
    ...state,
    attachments: state.attachments.map((attachment, i) => (i === index ? { file, url: null, name: file.name } : attachment)),
  });
}

export function removeChatAttachment(index: number) {
  setState({
    ...state,
    attachments: state.attachments.filter((_, i) => i !== index),
  });
}

export function clearChatAttachments() {
  setState({ ...state, attachments: [] });
}

let prefillAppend = false;
/** `append`: composer menambahkan `prefill` di bawah teks yang sudah ada, bukan menimpanya (R1, Send to main chat dari jendela OS). */
export function setChatPrefill(prefill: string | null, options?: { append?: boolean }) {
  prefillAppend = Boolean(options?.append);
  setState({ ...state, prefill });
}

/** Dibaca composer sekali saat mengonsumsi prefill. */
export function consumePrefillAppend(): boolean {
  const append = prefillAppend;
  prefillAppend = false;
  return append;
}

/** Lingkup unik draft sementara, juga membedakan sesi incognito dan akun. */
export function getChatDraftScope(): string {
  return state.tree
    ? `${activeReferenceScope}:leaf:${state.tree.activeLeafId ?? "root"}`
    : activeReferenceScope;
}

export function isChatArtifactActive(artifact: Record<string, unknown>, scope: string): boolean {
  return (
    scope === getChatDraftScope() &&
    state.messages.some((message) => message.artifacts?.includes(artifact))
  );
}

export function suggestArtifactDraft(text: string, scope: string): void {
  if (scope !== activeReferenceScope) return;
  publishArtifactDraft({ text, scope });
}

export function askAiAboutAttachment(options: {
  message: string;
  fileUrl: string;
  name: string;
  openWidget?: boolean;
}) {
  setState({
    ...state,
    open: options.openWidget ?? true,
    prefill: options.message,
    attachments: [{ file: null, url: options.fileUrl, name: options.name }],
  });
}

/**
 * Jeda buatan (ms) per frame token SSE sebelum melanjutkan ke frame
 * berikutnya, supaya teks jawaban AI tidak muncul secepat kedatangan
 * jaringan -- reveal terasa lebih pelan & mudah diikuti mata.
 */
const TOKEN_REVEAL_DELAY_MS = 30;

/** Versi lama yang dibawa ke pesan bot berikutnya (diisi retry, dikonsumsi saat pesan bot dibuat). */
let versionCarry: { versions: ResponseVersion[]; versionNumber: number } | null = null;

function consumeVersionCarry(): Partial<ChatMessage> {
  const carry = versionCarry;
  versionCarry = null;
  return carry ? { versions: carry.versions, versionNumber: carry.versionNumber } : {};
}

async function runStream(params: {
  regenerateOf?: string;
  editOf?: string;
  text: string;
  userName: string;
  botMessageId: string;
  errorText: string;
  attachments: ChatAttachment[];
  fileReferences: string[];
  repairHint?: RepairHint;
}): Promise<boolean> {
  const wasIncognito = state.incognito;
  const wasNewConversation = !wasIncognito && !state.conversationId;
  const startedAt = Date.now();
  const controller = new AbortController();
  const run: ChatRun = {
    id: uid(),
    referenceScope: activeReferenceScope,
    controller,
    attached: true,
    incognito: wasIncognito,
    conversationId: wasIncognito ? null : state.conversationId,
    slice: null,
  };
  runs.set(run.id, run);
  syncLiveConversationIds();
  try {
    let finalText = "";
    let finalCleanText = "";
    let latestFileUris = params.fileReferences;
    let segmentAcc = emptyAccumulator();
    let sawFinal = false;
    let pausedForInput = false;
    const stages: string[] = [];
    let toolActivity: ToolActivityItem[] = [];
    let reasoning: ReasoningState | undefined;
    const outlineGate = new ResponseOutlineGate();
    patchRunMessage(run, params.botMessageId, {
      responseOutline: undefined,
      renderKey:
        sliceOf(run).messages.find((message) => message.id === params.botMessageId)?.renderKey ??
        params.botMessageId,
    });
    const fileObjects = params.attachments
      .map((attachment) => attachment.file)
      .filter((file): file is File => file !== null);
    const fileUrl = params.attachments.find((attachment) => attachment.url)?.url ?? null;
    let completionEffectsApplied = false;
    const completeEffects = () => {
      if (run.revoked || completionEffectsApplied) return;
      completionEffectsApplied = true;
      if (wasIncognito) {
        // Sebelum membuka composer: riwayat giliran ini sudah siap untuk pesan berikutnya.
        if (run.attached) {
          setState({
            ...state,
            incognitoHistory: [
              ...state.incognitoHistory,
              { role: "user", text: params.text },
              { role: "model", text: finalCleanText || finalText },
            ],
            pending: false,
            attachments: [],
            fileReferences: latestFileUris,
          });
        }
      } else {
        applySlice(run, { pending: false, fileReferences: latestFileUris });
        if (run.attached) setState({ ...state, attachments: [] });
      }
    };
    for await (const frame of streamChat({
      message: params.text,
      conversationId: wasIncognito ? null : state.conversationId,
      incognito: wasIncognito,
      history: wasIncognito ? state.incognitoHistory : undefined,
      userName: params.userName,
      files: fileObjects,
      fileUrl,
      fileReferences: params.fileReferences,
      repairHint: params.repairHint,
      regenerateOf: params.regenerateOf,
      editOf: params.editOf,
      model: !wasIncognito && !state.conversationId ? takePendingModel() : undefined,
      signal: controller.signal,
      onTaskId: (taskId) => {
        run.taskId = taskId;
      },
      onReconnecting: (reconnecting) => patchRunMessage(run, params.botMessageId, { reconnecting }),
    })) {
      if (run.revoked) break;
      // Sesudah final hanya catatan Explain dan pembaruan belajar yang boleh memperbarui pesan.
      if (run.finalized && frame.type !== "explain_notes" && frame.type !== "learning_update") continue;
      const responseOutline = outlineGate.receive(frame);
      if (responseOutline) patchRunMessage(run, params.botMessageId, { responseOutline });
      const stateFrame = applyRunStateFrame(run, params.botMessageId, frame, startedAt);
      if (stateFrame === "ended") return false;
      if (stateFrame) continue;
      if (frame.type === "reasoning") {
        reasoning = applyReasoningFrame(reasoning, frame, finalText.length);
        patchRunMessage(run, params.botMessageId, { reasoning });
      } else if (frame.type === "tool_activity") {
        const item = parseToolActivity(frame);
        if (item) {
          toolActivity = upsertToolActivity(toolActivity, item, finalText.length);
          patchRunMessage(run, params.botMessageId, { toolActivity });
        }
      } else if (frame.type === "tool_output") {
        toolActivity = appendToolOutput(toolActivity, frame.id, frame.text);
        patchRunMessage(run, params.botMessageId, { toolActivity });
      } else if (frame.type === "status") {
        if (
          frame.conversation_id &&
          !wasIncognito &&
          run.conversationId !== frame.conversation_id
        ) {
          // Percakapan baru: id diketahui sejak frame pertama, supaya stream yang terlepas bisa dipasang kembali.
          run.conversationId = frame.conversation_id;
          applySlice(run, { conversationId: frame.conversation_id });
          void refreshConversationList(); // percakapan baru tampil di Recents selagi berjalan, bukan "No conversations yet."
        }
        stages.push(frame.stage);
        patchRunMessage(run, params.botMessageId, { stages: [...stages], retryAttempt: frame.stage === "retrying" ? frame.attempt : undefined });
      } else if (
        frame.type === "segment_start" ||
        frame.type === "segment_delta" ||
        frame.type === "segment_complete"
      ) {
        // Protokol v2: urutan teks -> visual -> teks dipertahankan; elemen terstruktur hanya muncul setelah divalidasi penuh.
        segmentAcc = applySegmentEvent(segmentAcc, frame);
        finalText = flattenMarkdown(segmentAcc.segments);
        patchRunMessage(run, params.botMessageId, {
          streamStatus: "partial",
          segments: segmentAcc.segments,
          protocolVersion: 2,
          text: finalText,
          artifacts: segmentAcc.artifacts.length > 0 ? segmentAcc.artifacts : undefined,
        });
        if (
          frame.type === "segment_complete" &&
          (frame.artifact as { type?: string } | undefined)?.type === "suggestions"
        ) {
          const items = (frame.artifact as { items?: unknown }).items;
          if (Array.isArray(items))
            patchRunMessage(run, params.botMessageId, { suggestions: items as FileSuggestion[] });
        }
        if (frame.type === "segment_delta") {
          await new Promise((resolve) => setTimeout(resolve, TOKEN_REVEAL_DELAY_MS));
        }
      } else if (frame.type === "token") {
        finalText += frame.text;
        patchRunMessage(run, params.botMessageId, { text: finalText, streamStatus: "partial" });
        await new Promise((resolve) => setTimeout(resolve, TOKEN_REVEAL_DELAY_MS));
      } else if (frame.type === "attachments") {
        // Backend menyimpan lampiran: tile di bubble jadi bisa diklik tanpa muat ulang.
        const lastRequest = sliceOf(run).lastRequest;
        const userMessageId =
          lastRequest?.botMessageId === params.botMessageId ? lastRequest.userMessageId : undefined;
        const userMessage = sliceOf(run).messages.find((message) => message.id === userMessageId);
        if (userMessage?.attachments) {
          const pool = [...frame.items];
          patchRunMessage(run, userMessage.id, {
            attachments: userMessage.attachments.map((attachment) => {
              const at = pool.findIndex((item) => item.name === attachment.name);
              if (at < 0) return attachment;
              const [item] = pool.splice(at, 1);
              return item.stored && item.file_id
                ? { ...attachment, fileId: item.file_id }
                : attachment;
            }),
          });
        }
      } else if (frame.type === "artifacts") {
        const items = frame.artifacts;
        const suggestionsItem = items.find(
          (item) => (item as { type?: string })?.type === "suggestions",
        ) as { type?: string; items?: unknown } | undefined;
        const rest = items.filter((item) => (item as { type?: string })?.type !== "suggestions");
        if (suggestionsItem && Array.isArray(suggestionsItem.items)) {
          patchRunMessage(run, params.botMessageId, {
            suggestions: suggestionsItem.items as FileSuggestion[],
          });
        }
        if (rest.length > 0) {
          patchRunMessage(run, params.botMessageId, { artifacts: rest });
        }
      } else if (frame.type === "ask_user_question") {
        const askQuestions = sanitizeAskUserQuestions(frame.questions);
        if (askQuestions.length === 0) {
          // Argumen model tidak layak tampil: jangan menjeda giliran (kartu kosong/crash), akhiri dengan teks yang ada.
          patchRunMessage(run, params.botMessageId, {
            streaming: false,
            text: finalText,
            streamStatus: "final",
          });
        } else {
          pausedForInput = true;
          patchRunMessage(run, params.botMessageId, {
            streaming: false,
            text: finalText,
            streamStatus: "awaiting_input",
          });
          applySlice(run, {
            activeQuestion: {
              pendingId: frame.pending_id,
              conversationId: frame.conversation_id ?? sliceOf(run).conversationId ?? "",
              botMessageId: params.botMessageId,
              questions: askQuestions,
              pinned: false,
            },
          });
          notifyAwaitingInput(askQuestions, frame.conversation_id ?? sliceOf(run).conversationId ?? null);
        }
      } else if (frame.type === "preference_saved") {
        // Phase 9: backend menyimpan preferensi eksplisit-stabil; tampil sebagai baris "Saved preference · Undo" di bawah jawaban (9f).
        const current = sliceOf(run).messages.find((message) => message.id === params.botMessageId)?.savedPreferences ?? [];
        patchRunMessage(run, params.botMessageId, { savedPreferences: [...current.filter((entry) => entry.key !== frame.key), frame] });
      } else if (frame.type === "error") {
        // Isi parsial yang sudah diterima dipertahankan; error tampil sebagai status "gagal", bukan mengganti jawaban.
        const hasPartial = finalText.trim().length > 0;
        patchRunMessage(run, params.botMessageId, {
          ...(hasPartial ? { errorMessage: frame.message } : { text: frame.message, error: true }),
          errorCode: frame.code,
          streamStatus: "failed",
          streaming: false,
        });
        applySlice(run, { pending: false });
        return false;
      } else if (frame.type === "done") {
        sawFinal = isValidFinalFrame(frame);
        finalCleanText = frame.message ?? finalText;
        const completedAt = frame.created_at ? Date.parse(frame.created_at) : Number.NaN;
        const completionTimePatch =
          frame.created_at && Number.isFinite(completedAt)
            ? { createdAt: completedAt, createdAtIso: frame.created_at }
            : { createdAt: Date.now() };
        // Segmen dari frame yang tidak final tervalidasi tidak dipakai (jangan tampilkan isi yang belum lengkap sebagai jawaban).
        const finalSegments =
          sawFinal &&
          (frame.protocol_version ?? 1) >= 2 &&
          Array.isArray(frame.segments) &&
          frame.segments.length > 0 &&
          frame.segments.every(isValidSegment)
            ? frame.segments
            : undefined;
        patchRunMessage(run, params.botMessageId, {
          id: frame.message_id ?? params.botMessageId,
          text: finalCleanText,
          streaming: false,
          prompt: params.text,
          durationMs: frame.duration_ms,
          inputTokens: frame.input_tokens,
          outputTokens: frame.output_tokens,
          costUsd: frame.cost_usd,
          ...completionTimePatch,
          sources: frame.sources ?? undefined,
          webSources: frame.web_sources ?? undefined,
          images: frame.images ?? undefined,
          model: frame.model ?? undefined,
          route: frame.route ?? undefined,
          memoryUsed: frame.memory_used ?? undefined,
          streamStatus: sawFinal ? "final" : "failed",
          errorMessage: sawFinal ? undefined : "The answer is incomplete or invalid.",
          // Frame v1 (server lama atau setelah resume) menghapus segmen sementara: render kembali lewat adapter legacy.
          segments: finalSegments,
          protocolVersion: finalSegments ? 2 : 1,
          ...(finalSegments && frame.artifacts ? { artifacts: frame.artifacts } : {}),
        });
        const elapsedMs = Date.now() - startedAt;
        if (elapsedMs > 5000) {
          void notifyDesktop({ category: "response_done", body: finalCleanText || finalText, conversationId: frame.conversation_id ?? sliceOf(run).conversationId });
        }
        const doneRequest = sliceOf(run).lastRequest;
        if (frame.message_id && doneRequest?.botMessageId === params.botMessageId) {
          applySlice(run, {
            lastRequest: {
              ...doneRequest,
              messageId: frame.message_id,
              botMessageId: frame.message_id,
            },
          });
        }
        if (!wasIncognito && frame.conversation_id) {
          run.conversationId = frame.conversation_id;
          applySlice(run, { conversationId: frame.conversation_id });
        }
        if (frame.file_uris && frame.file_uris.length > 0) {
          latestFileUris = frame.file_uris;
        }
        if (wasNewConversation && frame.conversation_id) {
          setTimeout(() => {
            void refreshConversationList();
          }, 4000);
        }
        // Backend memulihkan arsip saat menerima pesan; FE hanya membaca hasilnya.
        if (!wasIncognito && run.attached && state.activeConversation?.archived)
          void refreshConversationList();
        if (sawFinal) {
          startTail(run, frame.message_id ?? params.botMessageId);
          completeEffects();
          if (!wasIncognito && frame.conversation_id && frame.message_id) void pollLearned(frame.conversation_id, frame.message_id);
        }
      } else if (frame.type === "explain_notes") {
        if (!run.finalized || (frame.message_id && frame.message_id !== run.finalMessageId))
          continue;
        const notes = parseExplainNotes(frame.notes);
        if (notes.length > 0) patchRunMessage(run, run.finalMessageId!, { explainNotes: notes });
      } else if (frame.type === "learning_update") {
        if (!run.finalized || (frame.message_id && frame.message_id !== run.finalMessageId)) continue;
        learningSettled.add(run.finalMessageId!);
        const learned = parseLearned(frame.items);
        if (learned) patchRunMessage(run, run.finalMessageId!, { learned });
      }
    }
    if (!sawFinal && !pausedForInput) {
      // Stream berakhir tanpa event final tervalidasi (koneksi putus/ditutup server): jangan tampil selesai.
      patchRunMessage(run, params.botMessageId, {
        streaming: false,
        streamStatus:
          sliceOf(run).messages.find((m) => m.id === params.botMessageId)?.streamStatus === "failed"
            ? "failed"
            : "interrupted",
      });
      applySlice(run, { pending: false });
      return false;
    }
    completeEffects();
    return true;
  } catch (err) {
    if (run.finalized) {
      finishTail(run);
      return true;
    }
    // Sama dengan unggahan ditolak: pesan ditarik dan teks kembali ke composer (juga untuk "Stop lalu langsung kirim").
    if (err instanceof ChatUploadError || err instanceof ChatBusyError) {
      rollbackRejectedUpload(run, params, err);
      return false;
    }
    const wasAborted = err instanceof DOMException && err.name === "AbortError";
    if (wasAborted) {
      const running = sliceOf(run).messages.find((m) => m.id === params.botMessageId)?.toolActivity;
      patchRunMessage(run, params.botMessageId, {
        streaming: false,
        cancelled: true,
        streamStatus: "cancelled",
        ...(running ? { toolActivity: cancelRunning(running) } : {}),
      });
    } else {
      const partial = sliceOf(run)
        .messages.find((m) => m.id === params.botMessageId)
        ?.text.trim();
      patchRunMessage(
        run,
        params.botMessageId,
        partial
          ? { errorMessage: params.errorText, streaming: false, streamStatus: "interrupted" }
          : { text: params.errorText, error: true, streaming: false, streamStatus: "failed" },
      );
    }
    applySlice(run, { pending: false });
    return false;
  } finally {
    finishTail(run);
    runs.delete(run.id);
    syncLiveConversationIds();
    // Baca jalur kanonik setelah tail: hormati CAS backend dan pergantian cabang tab lain.
    if (
      !wasIncognito &&
      run.finalized &&
      run.attached &&
      run.conversationId &&
      state.conversationId === run.conversationId &&
      !state.pending &&
      !state.treeBusy
    )
      void refreshTreeMessages(run.conversationId, run.finalMessageId);
  }
}

/** Id pesan yang hasil belajarnya sudah datang lewat frame `learning_update`: polling cadangan tidak perlu menarik ulang. */
const learningSettled = new Set<string>();

/**
 * Tinjauan belajar jalan di thread latar setelah stream ditutup (9f-2); cadangan bila frame `learning_update` tidak datang (lambat/stream putus): tarik `learned` dari jalur aktif sampai ada hasil,
 * paling banyak 3 kali (jeda 2/4/8 dtk). Berhenti bila percakapan berganti.
 */
async function pollLearned(conversationId: string, messageId: string) {
  for (const delay of LEARNED_RETRY_DELAYS_MS) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (learningSettled.delete(messageId)) return; // frame `learning_update` sudah membawa hasilnya
    if (state.conversationId !== conversationId) return;
    const learned = (await fetchLearned(conversationId)).get(messageId);
    if (state.conversationId !== conversationId) return;
    if (learned) {
      patchMessage(messageId, { learned });
      return;
    }
  }
}

/** Batalkan stream yang sedang berjalan (no-op kalau tidak ada). */
export function cancelStream() {
  const run = attachedRun();
  if (!run) return;
  // Run Manager melepas tugas dari koneksi HTTP: memutus fetch saja tidak menghentikan pekerjaan di backend.
  if (run.taskId) void stopTask(run.taskId);
  run.controller.abort();
}

const MOVED_TO_BACKGROUND_TEXT = "Moved to background";
const BACKGROUND_POLL_MS = 4000;
const BACKGROUND_WATCH_MAX_MS = 20 * 60 * 1000;
const backgroundDoneListeners = new Set<() => void>();

/** Dipanggil saat giliran yang dipindah ke latar selesai (main.tsx memakainya untuk menyegarkan kueri `["background"]`). */
export function onBackgroundTurnDone(listener: () => void): () => void {
  backgroundDoneListeners.add(listener);
  return () => backgroundDoneListeners.delete(listener);
}

/** Tunggu baris tugas latar tidak lagi `running`, lalu muat ulang pesan (bila percakapannya tampil) dan beri tahu pendengar. */
async function watchAdoptedTurn(runId: string, conversationId: string) {
  const deadline = Date.now() + BACKGROUND_WATCH_MAX_MS;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, BACKGROUND_POLL_MS));
    try {
      const row = (await backgroundApi.list()).find((item) => item.id === runId);
      if (row && row.status === "running") continue;
    } catch {
      continue; // gangguan sesaat: coba lagi sampai batas waktu
    }
    break;
  }
  backgroundDoneListeners.forEach((listener) => listener());
  if (state.conversationId === conversationId) void refreshTreeMessages(conversationId);
}

/**
 * Pindahkan giliran yang sedang berjalan ke latar (5.7c S3): daftarkan lewat `adopt`, lalu lepas stream TANPA `stopTask`
 * (giliran terus berjalan di backend) dan ganti bubble parsial dengan catatan. `already_background` dianggap sukses.
 */
export async function moveTurnToBackground(): Promise<boolean> {
  const run = attachedRun();
  const conversationId = state.conversationId;
  if (!run?.taskId || !conversationId || run.incognito) return false;
  let adoptedId: string | null = null;
  try {
    adoptedId = (await backgroundApi.adopt(run.taskId, conversationId)).id;
  } catch (error) {
    if (!(error instanceof ApiError && error.code === "already_background")) {
      notify.error(error instanceof ApiError ? error.message : "Could not move this answer to the background.", { cause: error });
      return false;
    }
  }
  if (!runs.has(run.id) || run.finalized || run.revoked) return true; // selesai/terlepas selama menunggu: tidak ada yang dilepas
  const bot = [...sliceOf(run).messages].reverse().find((message) => message.role === "bot");
  if (bot) patchRunMessage(run, bot.id, { text: MOVED_TO_BACKGROUND_TEXT, streaming: false, streamStatus: "final", reconnecting: false });
  applySlice(run, { pending: false });
  run.revoked = true; // setelah patch: catch AbortError di runStream tidak boleh menimpa catatan
  run.controller.abort();
  if (adoptedId) void watchAdoptedTurn(adoptedId, conversationId);
  return true;
}

function describeAttachments(list: ChatAttachment[]): MessageAttachment[] {
  return list.map((attachment) => {
    const mimeType = attachment.file?.type || null;
    const isImage = Boolean(attachment.file && mimeType?.startsWith("image/"));
    return {
      name: attachment.name ?? attachment.file?.name ?? "file",
      mimeType,
      size: attachment.file?.size,
      originalSize: attachment.originalSize,
      previewUrl: isImage && attachment.file ? URL.createObjectURL(attachment.file) : undefined,
    };
  });
}

export async function sendChatMessage(options: {
  text: string;
  userName: string;
  localAnswer?: () => { text: string } | null;
  errorText: string;
  repairHint?: RepairHint;
}): Promise<boolean> {
  const text = options.text.trim();
  if (
    (!text && state.attachments.length === 0) ||
    state.pending ||
    state.treeBusy ||
    state.treeStale ||
    (editOperation && isCurrent(editOperation))
  )
    return false;
  // File yang bermasalah (mis. terlalu besar) memblokir pengiriman; composer tetap utuh.
  if (state.attachments.some((attachment) => attachment.issue || attachment.compressing) || chatAttachmentBytes() > MAX_UPLOAD_REQUEST_BYTES)
    return false;
  abortFinalizedRuns();
  if (liveStreamCount() >= MAX_CONCURRENT_STREAMS) {
    notify.error(`Up to ${MAX_CONCURRENT_STREAMS} answers can run at once. Wait for one to finish.`);
    return false;
  }
  ++sessionEpoch; // Kirim membatalkan load yang masih menunggu, termasuk resume init.
  const ticket = sessionTicket();
  if (state.activeQuestion?.pinned) {
    await closeActiveQuestion();
    if (!isCurrent(ticket)) return false;
  }
  const local = options.localAnswer?.();
  if (local) {
    setState({
      ...state,
      messages: [
        ...state.messages,
        { id: uid(), role: "user", text, createdAt: Date.now() },
        {
          id: uid(),
          role: "bot",
          text: local.text,
          createdAt: Date.now(),
          streamStatus: "final",
          source: "local",
          ...consumeVersionCarry(),
        },
      ],
      pending: false,
      attachments: [],
    });
    return true;
  }
  const userMessageId = uid();
  const botMessageId = uid();
  const currentAttachments = state.attachments;
  // File baru menggantikan konteks file lama: backend memakai file_references BILA ADA
  // dan mengabaikan file yang baru diunggah, jadi referensi lama tidak ikut dikirim.
  const currentFileReferences = currentAttachments.length > 0 ? [] : state.fileReferences;
  const messageAttachments = describeAttachments(currentAttachments);
  const attachmentNames = messageAttachments.map((attachment) => attachment.name);
  setState({
    ...state,
    messages: [
      ...state.messages,
      {
        id: userMessageId,
        role: "user",
        text,
        createdAt: Date.now(),
        fileNames: attachmentNames.length > 0 ? attachmentNames : undefined,
        attachments: messageAttachments.length > 0 ? messageAttachments : undefined,
      },
      {
        id: botMessageId,
        role: "bot",
        text: "",
        createdAt: Date.now(),
        streaming: true,
        streamStatus: "generating",
        ...consumeVersionCarry(),
      },
    ],
    pending: true,
    // Komposer bersih sejak pesan dikirim; konteks file tetap lewat fileReferences.
    attachments: [],
    fileReferences: currentFileReferences,
    lastRequest: {
      messageId: botMessageId,
      userMessageId,
      botMessageId,
      prompt: text,
      fileReferences: currentFileReferences,
      attachments: currentAttachments,
    },
  });
  return runStream({
    text,
    userName: options.userName,
    botMessageId,
    errorText: options.errorText,
    attachments: currentAttachments,
    fileReferences: currentFileReferences,
    repairHint: options.repairHint,
  });
}

async function truncateAndResend(options: {
  fromIndex: number;
  text: string;
  userName: string;
  localAnswer?: () => { text: string } | null;
  errorText: string;
  repairHint?: RepairHint;
  recoverAttachments?: MessageAttachment[];
  attachments?: ChatAttachment[];
  fileReferences?: string[];
  carry?: NonNullable<typeof versionCarry>;
  onFailure?: (
    reason: "attachment_expired" | "scope_changed" | "delete_failed" | "send_failed",
    name?: string,
  ) => void;
}): Promise<boolean> {
  if (
    !options.text.trim() ||
    state.pending ||
    options.fromIndex < 0 ||
    (editOperation && isCurrent(editOperation))
  )
    return false;
  abortFinalizedRuns();
  ++sessionEpoch;
  const ticket = sessionTicket();
  editOperation = ticket;
  const conversationId = state.conversationId;
  const incognito = state.incognito;
  const messagesBefore = state.messages;
  const cutoffMessage = messagesBefore[options.fromIndex];
  let recoveredAttachments: ChatAttachment[] | undefined;
  let cutoffIso = cutoffMessage?.createdAtIso;
  let attachmentFailure: { name?: string } | null = null;
  try {
    const ready = await prepareScopedEdit({
      isCurrent: () =>
        isCurrent(ticket) && state.messages[options.fromIndex]?.id === cutoffMessage?.id,
      prepare: async () => {
        if (!cutoffMessage) throw new Error("Edit target missing");
        if (options.recoverAttachments?.length) {
          const recovered = await recoverMessageAttachments(options.recoverAttachments);
          if (!recovered.ok) {
            attachmentFailure = { name: recovered.name };
            throw new Error("Attachment unavailable");
          }
          recoveredAttachments = recovered.attachments;
          if (!isCurrent(ticket)) return;
        }
        if (!incognito && conversationId && !cutoffIso) {
          const occurrence = messagesBefore
            .slice(0, options.fromIndex)
            .filter((m) => m.role === "user" && m.text === cutoffMessage.text).length;
          const rows = await listMessages(conversationId);
          cutoffIso = rows.filter((r) => r.role === "user" && r.content === cutoffMessage.text)[
            occurrence
          ]?.created_at;
          if (!cutoffIso) throw new Error("Persisted edit target missing");
        }
        if (
          (recoveredAttachments ?? options.attachments ?? state.attachments).some(
            (attachment) => attachment.issue || attachment.compressing,
          )
        )
          throw new Error("Attachment blocked");
      },
      remove: async () => {
        if (!incognito && conversationId && cutoffIso)
          await deleteMessagesFrom(conversationId, cutoffIso);
      },
    });
    if (ready !== "ready") {
      const failedAttachment = attachmentFailure as { name?: string } | null;
      options.onFailure?.(
        ready === "scope_changed" ? ready : failedAttachment ? "attachment_expired" : ready,
        failedAttachment?.name,
      );
      notify.error(
        ready === "scope_changed" ? "Edit cancelled because the conversation or mode changed." : "Could not delete history. Messages remain visible and the edit was not sent.",
      );
      return false;
    }
    // Tampilan belum dipotong sebelum penghapusan berhasil, sehingga snapshot
    // percakapan lama tidak pernah dipulihkan ke percakapan lain.
    setState({
      ...state,
      messages: state.messages.slice(0, options.fromIndex),
      attachments: recoveredAttachments ?? options.attachments ?? state.attachments,
      fileReferences: options.fileReferences ?? state.fileReferences,
      incognitoHistory: incognito
        ? state.incognitoHistory.slice(0, options.fromIndex)
        : state.incognitoHistory,
    });
    versionCarry = options.carry ?? null;
    if (editOperation === ticket) editOperation = null;
    const sent = await sendChatMessage({
      text: options.text,
      userName: options.userName,
      localAnswer: options.localAnswer,
      errorText: options.errorText,
      repairHint: options.repairHint,
    });
    if (!sent) options.onFailure?.("send_failed");
    return sent;
  } finally {
    if (editOperation === ticket) editOperation = null;
  }
}

async function recoverMessageAttachments(
  attachments: MessageAttachment[],
): Promise<{ ok: true; attachments: ChatAttachment[] } | { ok: false; name?: string }> {
  const recovered: ChatAttachment[] = [];
  for (const attachment of attachments) {
    if (!attachment.fileId) return { ok: false, name: attachment.name };
    const downloaded = await downloadChatFile(attachment.fileId);
    if ("error" in downloaded) return { ok: false, name: attachment.name };
    recovered.push({
      file: new File([downloaded.blob], attachment.name, {
        type: attachment.mimeType ?? downloaded.blob.type ?? "application/octet-stream",
      }),
      url: null,
      name: attachment.name,
    });
  }
  return { ok: true, attachments: recovered };
}

/** Hasil read tidak boleh mengganti stream, kartu aktif atau tujuan yang berubah selama await. */
async function refreshTreeMessages(conversationId: string, completedMessageId?: string) {
  if (
    !treeOptIn() ||
    state.activeQuestion ||
    state.treeBusy ||
    state.pending ||
    [...runs.values()].some((run) => run.conversationId === conversationId)
  )
    return;
  const ticket = sessionTicket();
  const readId = ++treeReadId;
  try {
    const loaded = await readConversationChat(conversationId);
    const restored = await withRestoredQuestion(conversationId, loaded.messages, loaded.tree);
    if (
      readId !== treeReadId ||
      !loaded.tree ||
      !isCurrent(ticket) ||
      state.conversationId !== conversationId ||
      state.pending ||
      state.treeBusy ||
      state.activeQuestion
    )
      return;
    const leafChanged = state.tree?.activeLeafId !== loaded.tree.activeLeafId;
    const messages = restored.messages.map((node) => {
      const previous = state.messages.find((message) => message.id === node.id);
      return {
        ...node,
        renderKey: previous?.renderKey,
        durationMs: node.durationMs ?? previous?.durationMs,
        inputTokens: node.inputTokens ?? previous?.inputTokens,
        outputTokens: node.outputTokens ?? previous?.outputTokens,
        costUsd: node.costUsd ?? previous?.costUsd,
        memoryUsed: previous?.memoryUsed,
        // Keadaan giliran yang hanya hidup di sesi (todo, goal, subagen, tugas latar, preferensi) tidak ada di baris tersimpan: jangan hilang saat muat ulang dari server.
        todos: previous?.todos,
        goal: previous?.goal,
        background: previous?.background,
        subagents: previous?.subagents,
        savedPreferences: previous?.savedPreferences,
        learned: node.learned ?? previous?.learned,
        toolActivity: node.toolActivity ?? previous?.toolActivity,
        reasoning: node.reasoning ?? previous?.reasoning,
      };
    });
    setState({
      ...state,
      messages,
      tree: loaded.tree,
      treeStale: Boolean(restored.treeStale),
      activeQuestion: restored.activeQuestion,
      lastRequest: null,
      fileReferences:
        leafChanged && loaded.tree.activeLeafId !== completedMessageId ? [] : state.fileReferences,
    });
  } catch {
    if (readId === treeReadId && isCurrent(ticket)) {
      // Pulih senyap di latar (syncTreeRecovery); toast/banner baru muncul bila percobaan habis.
      setState({ ...state, treeStale: Boolean(state.tree) });
    }
  }
}

export async function selectConversationBranch(messageId: string): Promise<boolean> {
  if (
    !state.tree ||
    state.incognito ||
    state.pending ||
    state.treeBusy ||
    state.treeStale ||
    state.activeQuestion ||
    !state.tree.nodes.some((node) => node.id === messageId)
  )
    return false;
  abortFinalizedRuns();
  ++sessionEpoch;
  ++treeReadId;
  const ticket = sessionTicket();
  const id = state.tree.conversationId;
  setState({ ...state, treeBusy: true });
  try {
    await activateTreeBranch(id, messageId);
    if (!isCurrent(ticket)) return false;
    const loaded = await readConversationChat(id);
    if (!isCurrent(ticket)) return false;
    if (!loaded.tree) throw new TreeUnavailableError();
    const restored = await withRestoredQuestion(id, loaded.messages, loaded.tree);
    if (!isCurrent(ticket)) return false;
    // Referensi Gemini sebelumnya dapat berasal dari cabang lain; pulihkan lampiran melalui row saat diperlukan.
    setState({
      ...state,
      messages: restored.messages,
      tree: loaded.tree,
      activeQuestion: restored.activeQuestion,
      treeStale: Boolean(restored.treeStale),
      lastRequest: null,
      fileReferences: [],
      prefill: null,
    });
    return !restored.treeStale;
  } catch (error) {
    if (isCurrent(ticket)) {
      setState({ ...state, treeStale: true });
      notify.error(
        error instanceof TreeUnavailableError ? "Conversation branches are unavailable. History is preserved." : "Could not load the branch. Try again.",
      );
    }
    return false;
  } finally {
    if (isCurrent(ticket)) setState({ ...state, treeBusy: false });
  }
}

export async function forkConversationAt(messageId: string): Promise<boolean> {
  if (
    !state.tree ||
    state.incognito ||
    state.pending ||
    state.treeBusy ||
    state.treeStale ||
    state.activeQuestion ||
    !state.tree.nodes.some((node) => node.id === messageId)
  )
    return false;
  ++sessionEpoch;
  const ticket = sessionTicket();
  const id = state.tree.conversationId;
  setState({ ...state, treeBusy: true });
  try {
    const fork = await forkTreeConversation(id, messageId);
    if (!isCurrent(ticket)) return false;
    // Lepas lock sebelum loadConversation mengambil ticket sendiri.
    setState({ ...state, treeBusy: false });
    await loadConversation(fork.conversationId);
    void refreshConversationList();
    return state.conversationId === fork.conversationId;
  } catch (error) {
    if (isCurrent(ticket))
      notify.error(
        error instanceof TreeUnavailableError ? "Conversation branches are unavailable. History is preserved." : "Could not load the branch. Try again.",
      );
    return false;
  } finally {
    if (isCurrent(ticket)) setState({ ...state, treeBusy: false });
  }
}

/** Tree edit/regenerate hanya memotong PROYEKSI UI; tidak menghapus row database. */
async function resendTreeMessage(options: {
  messageId: string;
  newText?: string;
  edit: boolean;
  userName: string;
  errorText: string;
  repairHint?: RepairHint;
}): Promise<EditAndResendResult> {
  const tree = state.tree;
  if (
    !tree ||
    state.incognito ||
    state.pending ||
    state.treeBusy ||
    state.treeStale ||
    state.activeQuestion
  )
    return { ok: false, reason: "send_failed" };
  const target = tree.nodes.find((node) => node.id === options.messageId);
  const user = options.edit ? target : tree.nodes.find((node) => node.id === target?.parentId);
  if (!target || target.role !== (options.edit ? "user" : "bot") || user?.role !== "user")
    return { ok: false, reason: "send_failed" };
  const text = options.edit ? (options.newText?.trim() ?? "") : user.text;
  if (options.edit && !text) return { ok: false, reason: "send_failed" };
  abortFinalizedRuns();
  ++sessionEpoch;
  const ticket = sessionTicket();
  editOperation = ticket;
  setState({ ...state, treeBusy: true });
  try {
    const recovered = await recoverMessageAttachments(user.attachments ?? []);
    if (!isCurrent(ticket)) return { ok: false, reason: "scope_changed" };
    if (!recovered.ok) return { ok: false, reason: "attachment_expired", name: recovered.name };
    const prefix = treePath(tree, options.edit ? user.parentId : user.id);
    const botMessageId = uid();
    const userMessageId = options.edit ? uid() : user.id;
    setState({
      ...state,
      treeBusy: false,
      pending: true,
      messages: [
        ...prefix,
        ...(options.edit
          ? [{ ...user, id: userMessageId, text, createdAt: Date.now(), createdAtIso: undefined }]
          : []),
        {
          id: botMessageId,
          role: "bot",
          text: "",
          createdAt: Date.now(),
          streaming: true,
          streamStatus: "generating",
        },
      ],
      lastRequest: {
        messageId: botMessageId,
        userMessageId,
        botMessageId,
        prompt: text,
        fileReferences: [],
        attachments: recovered.attachments,
      },
    });
    editOperation = null;
    const sent = await runStream({
      text,
      userName: options.userName,
      errorText: options.errorText,
      botMessageId,
      attachments: recovered.attachments,
      fileReferences: [],
      repairHint: options.repairHint,
      ...(options.edit ? { editOf: target.id } : { regenerateOf: target.id }),
    });
    return sent ? { ok: true } : { ok: false, reason: "send_failed" };
  } finally {
    if (editOperation === ticket) editOperation = null;
    if (isCurrent(ticket) && state.treeBusy) setState({ ...state, treeBusy: false });
  }
}

export async function editAndResend(options: {
  messageId: string;
  newText: string;
  userName: string;
  localAnswer?: (text: string) => { text: string } | null;
  errorText: string;
}): Promise<EditAndResendResult> {
  if (state.tree && !state.incognito) return resendTreeMessage({ ...options, edit: true });
  const index = state.messages.findIndex(
    (message) => message.id === options.messageId && message.role === "user",
  );
  if (index === -1 || state.pending) return { ok: false, reason: "attachment_expired" };
  const message = state.messages[index];
  const messageAttachments = message.attachments ?? [];
  let failure: EditAndResendResult = { ok: false, reason: "send_failed" };
  const sent = await truncateAndResend({
    fromIndex: index,
    text: options.newText,
    userName: options.userName,
    localAnswer: options.localAnswer ? () => options.localAnswer!(options.newText) : undefined,
    errorText: options.errorText,
    recoverAttachments: messageAttachments,
    onFailure: (reason, name) => {
      failure = { ok: false, reason, name };
    },
  });
  return sent ? { ok: true } : failure;
}

export async function retryChatMessage(options: {
  messageId: string;
  userName: string;
  localAnswer?: (prompt: string) => { text: string } | null;
  errorText: string;
}): Promise<boolean> {
  if (state.tree && !state.incognito)
    return (await resendTreeMessage({ ...options, edit: false })).ok;
  const request = state.lastRequest;
  if (!request || request.botMessageId !== options.messageId || state.pending) return false;
  const userIndex = state.messages.findIndex((message) => message.id === request.userMessageId);
  if (userIndex === -1) return false;
  // Retry membuat versi BARU dan mempertahankan versi sebelumnya (mis. gagal/terputus) secara jelas, tidak diganti diam-diam.
  const previous = state.messages.find((message) => message.id === request.botMessageId);
  let carry: NonNullable<typeof versionCarry> | undefined;
  if (previous) {
    const kept = [...(previous.versions ?? []), snapshotVersion(previous)].slice(
      -MAX_KEPT_VERSIONS,
    );
    carry = { versions: kept, versionNumber: (previous.versionNumber ?? 1) + 1 };
  }
  // Komposer sudah dibersihkan saat kirim, jadi pulihkan lampiran/konteks file permintaan
  // asli supaya retry mengirim ulang file yang sama.
  const retried = await truncateAndResend({
    fromIndex: userIndex,
    text: request.prompt,
    userName: options.userName,
    localAnswer: options.localAnswer ? () => options.localAnswer!(request.prompt) : undefined,
    errorText: options.errorText,
    attachments: request.attachments,
    fileReferences: request.fileReferences,
    carry,
  });
  versionCarry = null; // jangan bocor ke pesan lain bila pengiriman ulang dibatalkan lebih awal
  return retried;
}

/**
 * Perbaikan diagram di tempat: meregenerasi jawaban TERAKHIR (versi baru, versi lama dipertahankan di sesi ini) dengan
 * `repair_hint`; hint tidak pernah menjadi pesan user. Hanya untuk jawaban terakhir tanpa lampiran yang harus dipulihkan.
 */
export async function repairDiagramInPlace(options: {
  messageId: string;
  failedCode: string;
  error?: string;
  userName: string;
  errorText: string;
}): Promise<boolean> {
  if (state.tree && !state.incognito)
    return (
      await resendTreeMessage({
        ...options,
        edit: false,
        repairHint: { kind: "diagram", failedCode: options.failedCode, error: options.error },
      })
    ).ok;
  if (state.pending) return false;
  const botIndex = state.messages.findIndex(
    (message) => message.id === options.messageId && message.role === "bot",
  );
  if (botIndex === -1 || botIndex !== state.messages.length - 1) return false;
  const previous = state.messages[botIndex];
  const request = state.lastRequest?.botMessageId === options.messageId ? state.lastRequest : null;
  const userIndex = request
    ? state.messages.findIndex((message) => message.id === request.userMessageId)
    : botIndex - 1;
  const userMessage = state.messages[userIndex];
  if (!userMessage || userMessage.role !== "user") return false;
  // Tanpa lastRequest (setelah muat ulang) lampiran tidak bisa dipulihkan di sini: jangan kirim ulang tanpa file.
  if (!request && (userMessage.attachments?.length ?? 0) > 0) return false;
  const kept = [...(previous.versions ?? []), snapshotVersion(previous)].slice(-MAX_KEPT_VERSIONS);
  const carry = { versions: kept, versionNumber: (previous.versionNumber ?? 1) + 1 };
  const repaired = await truncateAndResend({
    fromIndex: userIndex,
    text: request ? request.prompt : userMessage.text,
    userName: options.userName,
    errorText: options.errorText,
    repairHint: { kind: "diagram", failedCode: options.failedCode, error: options.error },
    attachments: request?.attachments,
    fileReferences: request?.fileReferences,
    carry,
  });
  versionCarry = null;
  return repaired;
}

export async function respondToAction(options: {
  messageId: string;
  decisions: ActionDecisionInput[];
}): Promise<{ ok: boolean; results?: Array<{ id: string; status: string; detail?: string }> }> {
  const conversationId = state.conversationId;
  const ticket = sessionTicket();
  if (!conversationId) return { ok: false };
  try {
    const response = await submitActionResponse({
      conversationId,
      messageId: options.messageId,
      decisions: options.decisions,
    });
    if (!isCurrent(ticket)) return { ok: false };
    const loaded = await readConversationChat(conversationId);
    if (!isCurrent(ticket)) return { ok: false };
    setState({ ...state, messages: loaded.messages, tree: loaded.tree });
    return { ok: true, results: response.results };
  } catch {
    return { ok: false };
  }
}

type StreamSource = (hooks: {
  signal: AbortSignal;
  onTaskId: (taskId: string) => void;
  onReconnecting: (reconnecting: boolean) => void;
}) => AsyncGenerator<SseFrame>;

/** Lanjutkan satu giliran ke bubble bot yang sudah ada dari `source` (jawaban pertanyaan, atau run hidup yang disambung lagi). */
async function runResumeStream(params: {
  source: StreamSource;
  botMessageId: string;
  errorText?: string;
  /** Sebab kegagalan (kode frame `error`, kode penolakan pra-stream, atau "network"/"unknown"). */
  onFailure?: (code: string) => void;
}): Promise<boolean> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const run: ChatRun = {
    id: uid(),
    referenceScope: activeReferenceScope,
    controller,
    attached: true,
    incognito: false,
    conversationId: state.conversationId,
    slice: null,
  };
  runs.set(run.id, run);
  syncLiveConversationIds();
  try {
    let finalText = "";
    let finalCleanText = "";
    let sawFinal = false;
    let pausedAgain = false;
    let segmentAcc = emptyAccumulator();
    const stages: string[] = [];
    let toolActivity: ToolActivityItem[] = [];
    let reasoning: ReasoningState | undefined;
    const outlineGate = new ResponseOutlineGate();
    patchRunMessage(run, params.botMessageId, {
      responseOutline: undefined,
      renderKey:
        sliceOf(run).messages.find((message) => message.id === params.botMessageId)?.renderKey ??
        params.botMessageId,
    });
    for await (const frame of params.source({
      signal: controller.signal,
      onTaskId: (taskId) => {
        run.taskId = taskId;
      },
      onReconnecting: (reconnecting) => patchRunMessage(run, params.botMessageId, { reconnecting }),
    })) {
      if (run.finalized) continue;
      const responseOutline = outlineGate.receive(frame);
      if (responseOutline) patchRunMessage(run, params.botMessageId, { responseOutline });
      const stateFrame = applyRunStateFrame(run, params.botMessageId, frame, startedAt);
      if (stateFrame === "ended") return false;
      if (stateFrame) continue;
      if (frame.type === "reasoning") {
        reasoning = applyReasoningFrame(reasoning, frame, finalText.length);
        patchRunMessage(run, params.botMessageId, { reasoning });
      } else if (frame.type === "tool_activity") {
        const item = parseToolActivity(frame);
        if (item) {
          toolActivity = upsertToolActivity(toolActivity, item, finalText.length);
          patchRunMessage(run, params.botMessageId, { toolActivity });
        }
      } else if (frame.type === "tool_output") {
        toolActivity = appendToolOutput(toolActivity, frame.id, frame.text);
        patchRunMessage(run, params.botMessageId, { toolActivity });
      } else if (frame.type === "status") {
        stages.push(frame.stage);
        patchRunMessage(run, params.botMessageId, { stages: [...stages], retryAttempt: frame.stage === "retrying" ? frame.attempt : undefined });
      } else if (
        frame.type === "segment_start" ||
        frame.type === "segment_delta" ||
        frame.type === "segment_complete"
      ) {
        segmentAcc = applySegmentEvent(segmentAcc, frame);
        finalText = flattenMarkdown(segmentAcc.segments);
        patchRunMessage(run, params.botMessageId, {
          streamStatus: "partial",
          segments: segmentAcc.segments,
          protocolVersion: 2,
          text: finalText,
          artifacts: segmentAcc.artifacts.length > 0 ? segmentAcc.artifacts : undefined,
        });
        if (
          frame.type === "segment_complete" &&
          (frame.artifact as { type?: string } | undefined)?.type === "suggestions"
        ) {
          const items = (frame.artifact as { items?: unknown }).items;
          if (Array.isArray(items))
            patchRunMessage(run, params.botMessageId, { suggestions: items as FileSuggestion[] });
        }
        if (frame.type === "segment_delta")
          await new Promise((resolve) => setTimeout(resolve, TOKEN_REVEAL_DELAY_MS));
      } else if (frame.type === "token") {
        finalText += frame.text;
        patchRunMessage(run, params.botMessageId, { text: finalText, streamStatus: "partial" });
        await new Promise((resolve) => setTimeout(resolve, TOKEN_REVEAL_DELAY_MS));
      } else if (frame.type === "artifacts") {
        const items = frame.artifacts;
        const suggestionsItem = items.find(
          (item) => (item as { type?: string })?.type === "suggestions",
        ) as { type?: string; items?: unknown } | undefined;
        const rest = items.filter((item) => (item as { type?: string })?.type !== "suggestions");
        if (suggestionsItem && Array.isArray(suggestionsItem.items)) {
          patchRunMessage(run, params.botMessageId, {
            suggestions: suggestionsItem.items as FileSuggestion[],
          });
        }
        if (rest.length > 0) {
          patchRunMessage(run, params.botMessageId, { artifacts: rest });
        }
      } else if (frame.type === "ask_user_question") {
        const askQuestions = sanitizeAskUserQuestions(frame.questions);
        if (askQuestions.length === 0) {
          // Argumen model tidak layak tampil: jangan menjeda giliran (kartu kosong/crash), akhiri dengan teks yang ada.
          patchRunMessage(run, params.botMessageId, {
            streaming: false,
            text: finalText,
            streamStatus: "final",
          });
        } else {
          pausedAgain = true;
          patchRunMessage(run, params.botMessageId, {
            streaming: false,
            text: finalText,
            streamStatus: "awaiting_input",
          });
          applySlice(run, {
            activeQuestion: {
              pendingId: frame.pending_id,
              conversationId: frame.conversation_id ?? sliceOf(run).conversationId ?? "",
              botMessageId: params.botMessageId,
              questions: askQuestions,
              pinned: false,
            },
          });
          notifyAwaitingInput(askQuestions, frame.conversation_id ?? sliceOf(run).conversationId ?? null);
        }
      } else if (frame.type === "preference_saved") {
        // Phase 9: backend menyimpan preferensi eksplisit-stabil; tampil sebagai baris "Saved preference · Undo" di bawah jawaban (9f).
        const current = sliceOf(run).messages.find((message) => message.id === params.botMessageId)?.savedPreferences ?? [];
        patchRunMessage(run, params.botMessageId, { savedPreferences: [...current.filter((entry) => entry.key !== frame.key), frame] });
      } else if (frame.type === "error") {
        const hasPartial = finalText.trim().length > 0;
        patchRunMessage(run, params.botMessageId, {
          ...(hasPartial ? { errorMessage: frame.message } : { text: frame.message, error: true }),
          errorCode: frame.code,
          streamStatus: "failed",
          streaming: false,
        });
        applySlice(run, { pending: false });
        params.onFailure?.(frame.code ?? "unknown");
        return false;
      } else if (frame.type === "done") {
        sawFinal = isValidFinalFrame(frame);
        finalCleanText = frame.message ?? finalText;
        const finalSegments =
          sawFinal &&
          (frame.protocol_version ?? 1) >= 2 &&
          Array.isArray(frame.segments) &&
          frame.segments.length > 0 &&
          frame.segments.every(isValidSegment)
            ? frame.segments
            : undefined;
        patchRunMessage(run, params.botMessageId, {
          id: frame.message_id ?? params.botMessageId,
          text: finalCleanText,
          streaming: false,
          durationMs: frame.duration_ms,
          inputTokens: frame.input_tokens,
          outputTokens: frame.output_tokens,
          costUsd: frame.cost_usd,
          webSources: frame.web_sources ?? undefined,
          images: frame.images ?? undefined,
          model: frame.model ?? undefined,
          route: frame.route ?? undefined,
          streamStatus: sawFinal ? "final" : "failed",
          errorMessage: sawFinal ? undefined : "The answer is incomplete or invalid.",
          // Resume v1 memakai adapter teks; v2 mempertahankan segmen final tervalidasi.
          segments: finalSegments,
          protocolVersion: finalSegments ? 2 : 1,
          ...(finalSegments && frame.artifacts ? { artifacts: frame.artifacts } : {}),
        });
        const elapsedMs = Date.now() - startedAt;
        if (elapsedMs > 5000) {
          void notifyDesktop({ category: "response_done", body: finalCleanText || finalText, conversationId: frame.conversation_id ?? sliceOf(run).conversationId });
        }
        if (sawFinal) {
          startTail(run, frame.message_id ?? params.botMessageId);
          applySlice(run, { pending: false });
        }
      }
    }
    if (!sawFinal && !pausedAgain) {
      patchRunMessage(run, params.botMessageId, {
        streaming: false,
        streamStatus:
          sliceOf(run).messages.find((m) => m.id === params.botMessageId)?.streamStatus === "failed"
            ? "failed"
            : "interrupted",
      });
      applySlice(run, { pending: false });
      params.onFailure?.("network");
      return false;
    }
    if (!run.finalized) applySlice(run, { pending: false });
    return true;
  } catch (err) {
    if (run.finalized) {
      finishTail(run);
      return true;
    }
    const wasAborted = err instanceof DOMException && err.name === "AbortError";
    if (wasAborted) {
      const running = sliceOf(run).messages.find((m) => m.id === params.botMessageId)?.toolActivity;
      patchRunMessage(run, params.botMessageId, {
        streaming: false,
        cancelled: true,
        streamStatus: "cancelled",
        ...(running ? { toolActivity: cancelRunning(running) } : {}),
      });
    } else {
      params.onFailure?.(err instanceof AnswerRequestError ? err.code : "network");
      patchRunMessage(run, params.botMessageId, {
        text: params.errorText ?? "Sorry, something went wrong while processing your answer.",
        error: true,
        streaming: false,
        streamStatus: "failed",
      });
    }
    applySlice(run, { pending: false });
    return false;
  } finally {
    finishTail(run);
    runs.delete(run.id);
    syncLiveConversationIds();
    if (
      run.finalized &&
      run.attached &&
      run.conversationId &&
      state.conversationId === run.conversationId &&
      !state.pending &&
      !state.treeBusy
    )
      void refreshTreeMessages(run.conversationId, run.finalMessageId);
  }
}

/** Kirim jawaban ke pertanyaan aktif (ChatAskUserQuestion), lanjutkan
 * stream ke bubble pesan bot yang sama. */
export async function respondToAskUserQuestion(
  answers: AskUserQuestionAnswerInput[],
  rule?: CardRule,
  onRuleSaved?: () => void,
): Promise<boolean> {
  const question = state.activeQuestion;
  if (
    !question ||
    state.pending ||
    state.treeBusy ||
    state.treeStale
  )
    return false;
  const bot = state.messages.find((message) => message.id === question.botMessageId);
  const before: Partial<ChatMessage> = {
    text: bot?.text ?? "",
    error: bot?.error,
    errorMessage: bot?.errorMessage,
    segments: bot?.segments,
    protocolVersion: bot?.protocolVersion,
    streamStatus: bot?.streamStatus,
  };
  const epoch = ++sessionEpoch;
  setState({
    ...state,
    activeQuestion: null,
    pending: true,
  });
  patchMessage(question.botMessageId, { streaming: true, streamStatus: "generating" }); // sudah dijawab: header berjalan, bukan "Waiting for you"
  let failureCode = "unknown";
  let ruleSaved = false;
  const result = await deliverAnswerWithRetry({
    run: () =>
      runResumeStream({
        botMessageId: question.botMessageId,
        // Begitu server menerima aturan, kartu sudah disetujui: percobaan ulang memakai jalur jawab biasa (idempoten).
        source: (hooks) =>
          streamAskUserResponse({
            pendingId: question.pendingId,
            answers,
            ...hooks,
            rule: ruleSaved ? undefined : rule,
            onTaskId: (taskId) => {
              if (rule && !ruleSaved) {
                ruleSaved = true;
                onRuleSaved?.();
              }
              hooks.onTaskId?.(taskId);
            },
          }),
        onFailure: (code) => {
          failureCode = code;
        },
      }),
    retryable: () => answerErrorRetryable(failureCode),
    shouldStop: () =>
      sessionEpoch !== epoch ||
      state.messages.find((message) => message.id === question.botMessageId)?.streamStatus === "cancelled",
    onWait: (attempt) => {
      // Tampilkan keadaan sebenarnya: pesan kembali ke sebelum jawaban, dengan catatan percobaan ulang.
      patchMessage(question.botMessageId, {
        ...before,
        streaming: false,
        streamStatus: "interrupted",
        errorMessage: `Couldn't process your answer. Retrying in ${ANSWER_RETRY_DELAY_MS / 1000} s (attempt ${attempt} of ${ANSWER_RETRY_LIMIT})…`,
      });
    },
    onResume: () => {
      setState({ ...state, pending: true });
      patchMessage(question.botMessageId, { ...before, streaming: true, errorMessage: undefined });
    },
  });
  if (result === "exhausted" || result === "failed") {
    // Tetap gagal: kartu kembali dengan "Couldn't send your answer" + Retry; pesan kembali menunggu jawaban.
    patchMessage(question.botMessageId, { ...before, streaming: false, errorMessage: undefined, streamStatus: "awaiting_input" });
    // Aturan belum tersimpan: Retry tidak boleh mengirim Allow tanpa aturan, jadi panel dibuka lagi dengan pola tadi.
    const unsaved = rule && !ruleSaved ? rule : undefined;
    setState({ ...state, pending: false, activeQuestion: { ...question, sendFailed: true, failedAnswers: unsaved ? undefined : answers, failedRule: unsaved, failedCode: failureCode } });
  }
  return result === "sent";
}

/** Batalkan pertanyaan aktif -- hapus baris pending_tool_calls di
 * database lokal (best-effort, kartu tetap hilang dari UI terlepas hasilnya)
 * lalu bersihkan state. Dipanggil langsung dari tombol close, atau
 * otomatis dari sendChatMessage saat user kirim pesan lain sementara
 * pertanyaan disematkan. */
/**
 * 14c-4: kartu izin yang aktif baru saja kedaluwarsa. Kartu dilepas dari state (header, composer, dan titik sidebar tidak lagi menunggu), lalu backend
 * diminta menutupnya sekarang lewat baca pending-question (backend menutup izin kedaluwarsa saat dibaca) dan percakapan serta daftar dimuat ulang,
 * sehingga pesan "not run" dan status idle muncul tanpa menunggu penyapu 30 dtk atau muat ulang.
 */
/** 14c-5 (AS-41): jalankan ulang satu langkah tool yang galat; hasil menimpa kartu di tempat. Mengembalikan teks galat, atau null bila berhasil dikirim. */
export async function retryToolStep(callId: string): Promise<string | null> {
  const conversationId = state.conversationId;
  if (!conversationId || !state.messages.some((m) => m.toolActivity?.some((item) => item.id === callId))) return "This step is no longer in the chat.";
  try {
    const body = await apiJson<{ item: unknown }>(`/api/conversations/${encodeURIComponent(conversationId)}/tool-steps/${encodeURIComponent(callId)}/retry`, { method: "POST", json: {} });
    const item = parseToolActivity(body.item);
    const owner = state.messages.find((m) => m.toolActivity?.some((entry) => entry.id === callId));
    if (item && owner) patchMessage(owner.id, { toolActivity: owner.toolActivity!.map((entry) => (entry.id === callId ? item : entry)) });
    return null;
  } catch (error) {
    return error instanceof ApiError ? error.message : "Couldn't retry this step.";
  }
}

export async function settleExpiredQuestion(pendingId: string): Promise<void> {
  const asked = state.activeQuestion;
  const conversationId = state.conversationId;
  if (!asked || asked.pendingId !== pendingId || !conversationId) return;
  setState({ ...state, activeQuestion: null });
  // Jam klien dan server boleh selisih sedikit: bila server belum menganggapnya kedaluwarsa, tanya lagi sebentar (kartu tidak dipulihkan lebih dulu).
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const response = await fetch(`${CHAT_API_BASE}/api/conversations/${encodeURIComponent(conversationId)}/pending-question`, { headers: await getAuthHeaders() });
      if (!response.ok) break;
      const body = (await response.json()) as { pending_question?: { id?: string } | null };
      if (body.pending_question?.id !== pendingId) break;
    } catch {
      break; // backend tidak terjangkau: penyapu atau pemuatan berikutnya yang menutup
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  await refreshTreeMessages(conversationId);
  await refreshConversationList();
}

export async function closeActiveQuestion(): Promise<void> {
  const question = state.activeQuestion;
  if (!question) return;
  setState({ ...state, activeQuestion: null });
  try {
    await deletePendingToolCall(question.pendingId);
  } catch {
    // Baris DB gagal terhapus tidak boleh membuat UI macet -- kartu
    // sudah hilang dari state terlepas hasil panggilan ini.
  }
}
