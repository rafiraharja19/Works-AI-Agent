/**
 * Store Side Chat /btw (Phase 305). Satu sesi aktif per tab. Tidak menyentuh `chat-store`: giliran memakai `streamChat` dengan
 * `sideChat` (tanpa penulisan di backend), dan hanya sesi yang di-pin disimpan ke DB lewat `api.ts`.
 */

import { useSyncExternalStore } from "react";
import { streamChat } from "@/lib/chat-sse";
import { deleteSideChatPin, fetchSideChatPin, saveSideChatPin } from "./api";
import {
  appendTurn,
  applyDraftFrame,
  emptyDraft,
  fromPinMessages,
  needsLeaveWarning,
  needsReplaceConfirm,
  newSession,
  patchAssistant,
  toHistory,
  toPinMessages,
  type SideChatPosition,
  type SideChatSession,
} from "./model";

/** Konfirmasi yang menunggu jawaban pengguna (dirender host): ganti sesi lama, atau pindah percakapan dengan sesi belum di-pin. */
export type SideChatConfirm =
  | { kind: "replace"; conversationId: string; anchorMessageId: string | null }
  | { kind: "leave"; proceed: () => void };

type Snapshot = { session: SideChatSession | null; confirm: SideChatConfirm | null };

let snapshot: Snapshot = { session: null, confirm: null };
const listeners = new Set<() => void>();
let controller: AbortController | null = null;
/** Bertambah setiap sesi diganti/ditutup; callback lama yang telat mengabaikan dirinya. */
let epoch = 0;

function publish(next: Snapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

function emit(session: SideChatSession | null) {
  publish({ ...snapshot, session });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSideChat(): SideChatSession | null {
  return snapshot.session;
}

export function useSideChat(): SideChatSession | null {
  return useSyncExternalStore(
    subscribe,
    () => snapshot.session,
    () => null,
  );
}

export function useSideChatConfirm(): SideChatConfirm | null {
  return useSyncExternalStore(
    subscribe,
    () => snapshot.confirm,
    () => null,
  );
}

function uid(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function update(mutate: (session: SideChatSession) => SideChatSession, forEpoch: number) {
  const current = snapshot.session;
  if (!current || forEpoch !== epoch) return;
  emit(mutate(current));
}

function stopStream() {
  controller?.abort();
  controller = null;
}

/**
 * Buka /btw untuk jawaban `anchorMessageId`. Memanggil dua kali untuk jawaban yang sama hanya membuka lipatannya.
 * Penggantian sesi yang berisi harus dikonfirmasi UI lebih dulu (`needsReplaceConfirm`); pin lama dihapus.
 */
export function openSideChat(conversationId: string, anchorMessageId: string | null): void {
  const current = snapshot.session;
  if (current && current.conversationId === conversationId && current.anchorMessageId === anchorMessageId) {
    if (current.folded) emit({ ...current, folded: false });
    return;
  }
  if (current?.pinned) void deleteSideChatPin(current.conversationId);
  stopStream();
  epoch += 1;
  emit(newSession(conversationId, anchorMessageId));
}

/** Pulihkan pin saat percakapan dibuka. Sesi tak di-pin dari percakapan lain dibuang (UI sudah memperingatkan). */
export async function restoreSideChat(conversationId: string): Promise<void> {
  const current = snapshot.session;
  if (current?.conversationId === conversationId) return;
  stopStream();
  epoch += 1;
  const forEpoch = epoch;
  emit(null);
  const pin = await fetchSideChatPin(conversationId);
  if (forEpoch !== epoch || !pin) return;
  const restored = fromPinMessages(pin.conversationId, pin.anchorMessageId, pin.messages);
  if (restored) emit({ ...restored, folded: true });
}

/** Buang sesi dari tampilan tanpa menghapus pin di DB (pindah percakapan). */
export function dismissSideChatLocally(): void {
  stopStream();
  epoch += 1;
  emit(null);
}

/** Tombol (x): tutup dan HAPUS riwayat, termasuk pin di DB. */
export function closeSideChat(): void {
  const current = snapshot.session;
  stopStream();
  epoch += 1;
  emit(null);
  if (current?.pinned) void deleteSideChatPin(current.conversationId);
}

export function toggleSideChatFold(): void {
  const current = snapshot.session;
  if (current) emit({ ...current, folded: !current.folded });
}

export function setSideChatHeight(height: number | null): void {
  const current = snapshot.session;
  if (current) emit({ ...current, height });
}

export function setSideChatPosition(position: SideChatPosition): void {
  const current = snapshot.session;
  if (current) emit({ ...current, position });
}

async function persistPin(session: SideChatSession): Promise<boolean> {
  if (!session.anchorMessageId) return false;
  return saveSideChatPin(session.conversationId, session.anchorMessageId, toPinMessages(session));
}

/** Pin: simpan ke DB agar bertahan setelah refresh/pindah. Mengembalikan false bila gagal (status tak berubah). */
export async function pinSideChat(): Promise<boolean> {
  const current = snapshot.session;
  if (!current || current.pending) return false;
  const forEpoch = epoch;
  if (!(await persistPin(current))) return false;
  update((session) => ({ ...session, pinned: true }), forEpoch);
  return true;
}

export async function unpinSideChat(): Promise<void> {
  const current = snapshot.session;
  if (!current?.pinned) return;
  await deleteSideChatPin(current.conversationId);
  update((session) => ({ ...session, pinned: false }), epoch);
}

/** Kirim satu pertanyaan sampingan. Tidak melakukan apa pun bila sesi tidak ada atau masih menjawab. */
export async function sendSideChat(
  text: string,
  options: { userName: string; files?: File[] },
): Promise<void> {
  const trimmed = text.trim();
  const current = snapshot.session;
  if (!current || current.pending || (!trimmed && !options.files?.length)) return;
  const assistantId = uid();
  const history = toHistory(current);
  const forEpoch = epoch;
  emit(appendTurn(current, { id: uid(), text: trimmed }, assistantId, new Date().toISOString()));

  const abort = new AbortController();
  controller = abort;
  let draft = emptyDraft();
  let failed: string | undefined;
  try {
    for await (const frame of streamChat({
      message: trimmed,
      conversationId: null,
      incognito: false,
      userName: options.userName,
      files: options.files ?? null,
      sideChat: { conversationId: current.conversationId, anchorMessageId: current.anchorMessageId, history },
      signal: abort.signal,
    })) {
      if (forEpoch !== epoch) return;
      const applied = applyDraftFrame(draft, frame);
      draft = applied.draft;
      update(
        (session) =>
          patchAssistant(session, assistantId, {
            text: applied.text,
            ...(draft.redirectQuestion ? { redirectQuestion: draft.redirectQuestion } : {}),
          }),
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
    if (controller === abort) controller = null;
  }
  if (forEpoch !== epoch) return;
  update((session) => ({ ...patchAssistant(session, assistantId, { streaming: false, ...(failed ? { error: true } : {}) }), pending: false }), forEpoch);
  const settled = snapshot.session;
  if (!failed && settled?.pinned) void persistPin(settled);
}

/**
 * Titik masuk UI untuk membuka /btw: meminta konfirmasi bila sesi lama berisi dan akan digantikan, selain itu langsung buka.
 */
export function requestOpenSideChat(conversationId: string, anchorMessageId: string | null): void {
  if (needsReplaceConfirm(snapshot.session, conversationId, anchorMessageId)) {
    publish({ ...snapshot, confirm: { kind: "replace", conversationId, anchorMessageId } });
    return;
  }
  openSideChat(conversationId, anchorMessageId);
}

/**
 * Penjaga pindah percakapan (didaftarkan ke chat-store). true = boleh lanjut. Bila sesi belum di-pin dan berisi, kembalikan
 * false dan minta konfirmasi; `proceed` dipanggil lagi hanya setelah pengguna setuju (sesi dibuang dulu).
 */
export function guardConversationLeave(targetConversationId: string | null, proceed: () => void): boolean {
  const session = snapshot.session;
  if (!session || session.conversationId === targetConversationId || !needsLeaveWarning(session)) return true;
  publish({ ...snapshot, confirm: { kind: "leave", proceed } });
  return false;
}

export function answerSideChatConfirm(accepted: boolean): void {
  const confirm = snapshot.confirm;
  if (!confirm) return;
  publish({ ...snapshot, confirm: null });
  if (!accepted) return;
  if (confirm.kind === "replace") openSideChat(confirm.conversationId, confirm.anchorMessageId);
  else {
    dismissSideChatLocally();
    confirm.proceed();
  }
}

/** Hanya untuk fixture dev: pasang sesi siap pakai tanpa jaringan. */
export function __devSeedSideChat(session: SideChatSession | null): void {
  stopStream();
  epoch += 1;
  emit(session);
}
