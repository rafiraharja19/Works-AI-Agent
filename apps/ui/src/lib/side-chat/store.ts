/**
 * Store Side Chat bertab (14b.10c). Satu kumpulan tab untuk percakapan yang sedang dibuka; tiap tab punya stream sendiri
 * sehingga beberapa tab bisa menjawab bersamaan. Tidak menyentuh `chat-store`: giliran memakai `streamChat` dengan `sideChat`
 * (tanpa penulisan di main chat), dan tab disimpan otomatis ke server lewat `api.ts` setelah tiap giliran selesai.
 */

import { useSyncExternalStore } from "react";
import { streamChat } from "@/lib/chat-sse";
import { createSideChatTab, deleteSideChatTab, listSideChatTabs, updateSideChatTab } from "./api";
import {
  activateTab,
  addTab,
  appendTurn,
  applyDraftFrame,
  canAddTab,
  emptyDraft,
  emptyState,
  fromServerTab,
  newTab,
  patchAssistant,
  patchTab,
  removeTab,
  tabTitle,
  toHistory,
  toStoredMessages,
  type SideChatState,
  type SideChatTab,
} from "./model";

let snapshot: SideChatState | null = null;
const listeners = new Set<() => void>();
const controllers = new Map<string, AbortController>();
/** Bertambah setiap percakapan berganti; callback lama yang telat mengabaikan dirinya. */
let epoch = 0;

function emit(next: SideChatState | null) {
  snapshot = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSideChat(): SideChatState | null {
  return snapshot;
}

export function useSideChat(): SideChatState | null {
  return useSyncExternalStore(subscribe, () => snapshot, () => null);
}

function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

let loading: Promise<void> | null = null;

function abortAll() {
  for (const controller of controllers.values()) controller.abort();
  controllers.clear();
}

function update(mutate: (state: SideChatState) => SideChatState, forEpoch: number) {
  if (!snapshot || forEpoch !== epoch) return;
  emit(mutate(snapshot));
}

function findTab(tabId: string): SideChatTab | undefined {
  return snapshot?.tabs.find((tab) => tab.id === tabId);
}

/** Pulihkan tab percakapan ini dari server. Panel tetap tertutup; percakapan lain membatalkan stream yang masih berjalan. */
export function loadSideChats(conversationId: string): Promise<void> {
  if (snapshot?.conversationId === conversationId) return loading ?? Promise.resolve();
  const run = fetchSideChats(conversationId);
  loading = run;
  void run.finally(() => {
    if (loading === run) loading = null;
  });
  return run;
}

/** Menunggu pemulihan tab yang berjalan: Ctrl+; sebelum selesai tidak boleh membuat tab kosong yang lalu ditimpa hasil server. */
export function sideChatsReady(): Promise<void> {
  return loading ?? Promise.resolve();
}

async function fetchSideChats(conversationId: string): Promise<void> {
  abortAll();
  epoch += 1;
  const forEpoch = epoch;
  emit(emptyState(conversationId));
  const rows = await listSideChatTabs(conversationId);
  if (forEpoch !== epoch) return;
  const tabs = rows.flatMap((row) => {
    const tab = fromServerTab(row);
    return tab ? [tab] : [];
  });
  emit({ conversationId, tabs, activeTabId: tabs[0]?.id ?? null, panelOpen: false });
}

/** Buang semua dari tampilan tanpa menghapus apa pun di server (percakapan baru / tanpa id / incognito). */
export function dismissSideChatLocally(): void {
  abortAll();
  epoch += 1;
  emit(null);
}

/**
 * Tab baru untuk jawaban `anchorMessageId` (jawaban final terakhir saat dibuka; dibekukan). null bila sudah penuh.
 * Percakapan yang berbeda dari yang sedang dimuat mengganti seluruh kumpulan tab.
 */
export function openSideChatTab(conversationId: string, anchorMessageId: string | null): string | null {
  if (snapshot && snapshot.conversationId !== conversationId) {
    abortAll();
    epoch += 1;
    emit(null);
  }
  const state = snapshot ?? emptyState(conversationId);
  if (!canAddTab(state)) return null;
  const tab = newTab(uid(), anchorMessageId);
  emit(addTab(state, tab));
  return tab.id;
}

/** Titik masuk UI (menu, Ctrl+;, /btw): buka panel bila sudah punya tab, selain itu buat tab pertama. */
export function requestOpenSideChat(conversationId: string, anchorMessageId: string | null): string | null {
  if (snapshot && snapshot.conversationId === conversationId && snapshot.tabs.length > 0) {
    emit({ ...snapshot, panelOpen: true });
    return snapshot.activeTabId;
  }
  return openSideChatTab(conversationId, anchorMessageId);
}

export function setSideChatPanelOpen(open: boolean): void {
  if (snapshot) emit({ ...snapshot, panelOpen: open });
}

export function activateSideChatTab(tabId: string): void {
  if (snapshot) emit(activateTab(snapshot, tabId));
}

/**
 * Tutup tab: stream-nya dibatalkan dan barisnya dihapus di server. Mengembalikan tab yang dibuang supaya UI bisa
 * menawarkan Undo (`reopenSideChatTab`); null bila tab tidak ada.
 */
export function closeSideChatTab(tabId: string): SideChatTab | null {
  const state = snapshot;
  const tab = findTab(tabId);
  if (!state || !tab) return null;
  controllers.get(tabId)?.abort();
  controllers.delete(tabId);
  emit(removeTab(state, tabId));
  if (tab.serverId) void deleteSideChatTab(state.conversationId, tab.serverId);
  return tab;
}

/** Undo penutupan: pasang tab lagi (tanpa giliran yang belum selesai) dan simpan ulang ke server. */
export function reopenSideChatTab(tab: SideChatTab): void {
  const state = snapshot;
  if (!state || !canAddTab(state)) return;
  const restored: SideChatTab = {
    ...tab,
    serverId: null,
    pending: false,
    saved: true,
    messages: tab.messages.filter((message) => !message.streaming),
  };
  emit(addTab(state, restored));
  void persistTab(restored.id, epoch);
}

/**
 * Pindahkan tab ke jendela OS (L5.5): tab keluar dari panel tanpa menghapus barisnya di server; stream yang berjalan dibatalkan
 * dan jawaban yang belum selesai dibuang (seperti `reopenSideChatTab`). Mengembalikan tab untuk diserahkan ke jendela; null bila tak ada.
 */
export function detachSideChatTab(tabId: string): { conversationId: string; tab: SideChatTab } | null {
  const state = snapshot;
  const tab = findTab(tabId);
  if (!state || !tab) return null;
  controllers.get(tabId)?.abort();
  controllers.delete(tabId);
  emit(removeTab(state, tabId));
  return { conversationId: state.conversationId, tab: { ...tab, pending: false, messages: tab.messages.filter((message) => !message.streaming) } };
}

/** Tab kembali dari jendela OS: menggantikan tab dengan id yang sama (atau ditambahkan), lalu diaktifkan dan panel dibuka. */
export function attachSideChatTab(tab: SideChatTab): void {
  const state = snapshot;
  if (!state) return;
  const exists = state.tabs.some((current) => current.id === tab.id);
  if (!exists && !canAddTab(state)) return;
  const base = exists ? patchTab(state, tab.id, tab) : addTab(state, tab);
  emit({ ...base, activeTabId: tab.id, panelOpen: true });
}

/** Jendela OS: pasang satu tab milik percakapan itu sebagai seluruh isi store jendela (panel dianggap terbuka). */
export function seedSideChatWindow(conversationId: string, tab: SideChatTab): void {
  abortAll();
  epoch += 1;
  emit({ ...addTab(emptyState(conversationId), tab), panelOpen: true });
}

/** Simpan tab: POST bila belum punya baris di server, selain itu PATCH. Gagal → `saved: false` (dicoba lagi giliran berikutnya). */
async function persistTab(tabId: string, forEpoch: number): Promise<void> {
  const state = snapshot;
  const tab = findTab(tabId);
  if (!state || !tab || forEpoch !== epoch) return;
  const stored = toStoredMessages(tab);
  if (stored.length === 0 || !tab.anchorMessageId) return;
  let ok: boolean;
  let serverId = tab.serverId;
  if (serverId) {
    ok = await updateSideChatTab(state.conversationId, serverId, { messages: stored });
  } else {
    serverId = await createSideChatTab(state.conversationId, tab.anchorMessageId, stored, tab.title);
    ok = serverId !== null;
  }
  update((current) => patchTab(current, tabId, { saved: ok, ...(serverId ? { serverId } : {}) }), forEpoch);
}

/** Kirim satu pertanyaan di tab. Tidak melakukan apa pun bila tab tidak ada atau masih menjawab. */
export async function sendSideChat(
  tabId: string,
  text: string,
  options: { userName: string; files?: File[] },
): Promise<void> {
  const trimmed = text.trim();
  const state = snapshot;
  const tab = findTab(tabId);
  if (!state || !tab || tab.pending || (!trimmed && !options.files?.length)) return;
  const assistantId = uid();
  const history = toHistory(tab);
  const forEpoch = epoch;
  const conversationId = state.conversationId;
  emit(patchTab(state, tabId, appendTurn(tab, { id: uid(), text: trimmed }, assistantId, new Date().toISOString())));

  const startedAt = Date.now();
  const abort = new AbortController();
  controllers.set(tabId, abort);
  let draft = emptyDraft();
  let failed: string | undefined;
  try {
    for await (const frame of streamChat({
      message: trimmed,
      conversationId: null,
      incognito: false,
      userName: options.userName,
      files: options.files ?? null,
      sideChat: { conversationId, anchorMessageId: tab.anchorMessageId, history },
      signal: abort.signal,
    })) {
      if (forEpoch !== epoch) return;
      const applied = applyDraftFrame(draft, frame);
      draft = applied.draft;
      update(
        (current) =>
          patchTab(
            current,
            tabId,
            patchAssistant(findInState(current, tabId), assistantId, {
              text: applied.text,
              stages: draft.stages,
              ...(draft.redirectQuestion ? { redirectQuestion: draft.redirectQuestion } : {}),
            }),
          ),
        forEpoch,
      );
      if (applied.final) {
        failed = applied.error;
        break;
      }
    }
  } catch (error) {
    if (abort.signal.aborted) return;
    failed = error instanceof Error ? error.message : "Failed";
  } finally {
    if (controllers.get(tabId) === abort) controllers.delete(tabId);
  }
  if (forEpoch !== epoch || !findTab(tabId)) return;
  update(
    (current) =>
      patchTab(current, tabId, {
        ...patchAssistant(findInState(current, tabId), assistantId, { streaming: false, durationMs: Date.now() - startedAt, ...(failed ? { error: true } : {}) }),
        pending: false,
      }),
    forEpoch,
  );
  if (!failed) await persistTab(tabId, forEpoch);
}

function findInState(state: SideChatState, tabId: string): SideChatTab {
  return state.tabs.find((tab) => tab.id === tabId) ?? newTab(tabId, null);
}

/** Judul tab untuk tampilan (judul tersimpan atau 6 kata pertama pertanyaan). */
export function titleOf(tab: SideChatTab): string {
  return tabTitle(tab);
}

/** Hanya untuk fixture dev/uji: pasang state siap pakai tanpa jaringan. */
export function __devSeedSideChat(state: SideChatState | null): void {
  abortAll();
  epoch += 1;
  emit(state);
}
