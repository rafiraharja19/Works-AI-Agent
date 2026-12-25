// Sesi edit Word per tab (34.19d). Editor hidup di elemen milik sesi, bukan di pohon FileTab: tab yang tidak aktif
// dan pindah halaman melepas FileTab, sedangkan suntingan yang belum disimpan harus bertahan.
import { unzipSync } from "fflate";
import { useSyncExternalStore } from "react";
import type { DesktopFileWrites, FileWriteRefusal } from "@/lib/api";
import { notify } from "@/lib/notify";
import { setCloseGuard } from "@/lib/workspace/store";

export type EditSession = {
  host: HTMLDivElement;
  name: string;
  /** Yang ada di berkas tetapi tidak digambar editor; `null` bila tidak ada. */
  hidden: string | null;
  dirty: boolean;
  saving: boolean;
  /** Simpan terakhir ditolak: `changed` = berubah di disk. */
  problem: FileWriteRefusal | null;
};
/** `refused` = kenapa berkas tidak bisa diedit; `failed` = editor tidak bisa membukanya. */
export type EditState = EditSession | { refused: FileWriteRefusal | "failed" } | null;
export type PendingClose = { tabId: string; name: string; proceed: () => void } | null;

type Editor = { save(): Promise<ArrayBuffer | null>; destroy(): void };
type Internal = { id: string; path: string; conversationId: string | null; hash: string; revision: number; editor: Editor | null };

const states = new Map<string, Exclude<EditState, null>>();
const internals = new Map<string, Internal>();
const listeners = new Set<() => void>();
let pending: PendingClose = null;

const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const writes = () => window.works?.desktop?.files as DesktopFileWrites | undefined;

export const useEditState = (tabId: string): EditState => useSyncExternalStore(subscribe, () => states.get(tabId) ?? null);
export const usePendingClose = () => useSyncExternalStore(subscribe, () => pending);
export const useIsDirty = (tabId: string) =>
  useSyncExternalStore(subscribe, () => {
    const state = states.get(tabId);
    return Boolean(state && "dirty" in state && state.dirty);
  });

export const unsavedCount = () => [...states.values()].filter((state) => "dirty" in state && state.dirty).length;

function patch(tabId: string, change: Partial<EditSession>) {
  const state = states.get(tabId);
  if (!state || "refused" in state) return;
  states.set(tabId, { ...state, ...change });
  emit();
}

export function hiddenInEditor(bytes: Uint8Array): string | null {
  const found: string[] = [];
  try {
    let charts = false;
    const parts = unzipSync(bytes, {
      filter: (file) => {
        charts ||= file.name.startsWith("word/charts/");
        return file.name === "word/document.xml" || file.name === "word/comments.xml";
      },
    });
    const has = (part: string, pattern: RegExp) => pattern.test(new TextDecoder().decode(parts[part] ?? new Uint8Array()));
    if (charts) found.push("charts");
    if (has("word/comments.xml", /<w:comment[\s/>]/)) found.push("comments");
    if (has("word/document.xml", /<w:(ins|del)[\s/>]/)) found.push("tracked changes");
  } catch {
    return null; // bukan zip: editor sendiri yang melaporkan berkas rusak
  }
  if (!found.length) return null;
  const list = found.length > 2 ? `${found.slice(0, -1).join(", ")}, and ${found.at(-1)}` : found.join(" and ");
  return list[0]!.toUpperCase() + list.slice(1);
}

function destroy(tabId: string) {
  internals.get(tabId)?.editor?.destroy();
  internals.delete(tabId);
}

export function discardEdit(tabId: string) {
  destroy(tabId);
  states.delete(tabId);
  if (pending?.tabId === tabId) pending = null;
  emit();
}

const starting = new Set<string>();

export async function startEdit(tabId: string, path: string, conversationId: string | null) {
  const files = writes();
  if (!files || starting.has(tabId)) return;
  starting.add(tabId);
  try {
    const answer = await files.edit(path, conversationId);
    if (!answer.ok) {
      if (answer.code !== "canceled") states.set(tabId, { refused: answer.code });
      return emit();
    }
    const { mountEditor } = await import("@/components/file-preview/docx-edit-host");
    destroy(tabId);
    const host = document.createElement("div");
    host.className = "h-full w-full";
    host.addEventListener("keydown", (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      event.stopPropagation();
      void saveEdit(tabId);
    });
    const internal: Internal = { id: answer.id, path: answer.path, conversationId, hash: answer.hash, revision: 0, editor: null };
    internals.set(tabId, internal);
    const name = answer.path.split(/[\\/]/).pop()!;
    states.set(tabId, { host, name, hidden: hiddenInEditor(answer.data), dirty: false, saving: false, problem: null });
    const current = () => internals.get(tabId) === internal;
    internal.editor = mountEditor(host, name, answer.data, {
      onChange: () => {
        if (!current()) return;
        internal.revision++;
        patch(tabId, { dirty: true });
      },
      onFail: () => {
        if (!current()) return;
        destroy(tabId);
        states.set(tabId, { refused: "failed" });
        emit();
      },
      onSave: () => void saveEdit(tabId),
    });
    emit();
  } catch {
    discardEdit(tabId);
    states.set(tabId, { refused: "failed" });
    emit();
  } finally {
    starting.delete(tabId);
  }
}

/** Tulis lewat `send`; suntingan tetap ada bila ditolak. `resolves`: berhasil berarti masalah lama selesai. */
async function write(tabId: string, send: (internal: Internal, data: Uint8Array) => Promise<FileWriteRefusal | null>, resolves = true) {
  const internal = internals.get(tabId);
  const state = states.get(tabId);
  if (!internal?.editor || !state || "refused" in state || state.saving) return false;
  patch(tabId, { saving: true });
  let code: FileWriteRefusal | null = "write_failed";
  try {
    const buffer = await internal.editor.save();
    if (buffer) code = await send(internal, new Uint8Array(buffer));
  } catch {
    // tetap "write_failed"
  }
  if (internals.get(tabId) !== internal) return false;
  patch(tabId, { saving: false, ...(code === "canceled" || (code === null && !resolves) ? {} : { problem: code }) });
  return code === null;
}

/** `true` = tidak ada lagi yang belum disimpan. */
export async function saveEdit(tabId: string, overwrite = false): Promise<boolean> {
  const state = states.get(tabId);
  if (!state || "refused" in state) return false;
  if (!state.dirty && !overwrite) return true;
  return write(tabId, async (internal, data) => {
    const revision = internal.revision;
    const answer = await writes()!.save(internal.id, data, internal.hash, overwrite ? { overwrite } : undefined);
    if (!answer.ok) return answer.code;
    internal.hash = answer.hash;
    if (internal.revision === revision) patch(tabId, { dirty: false });
    return null;
  });
}

export function saveEditCopy(tabId: string) {
  return write(tabId, async (internal, data) => {
    const answer = await writes()!.saveCopy(internal.id, data);
    if (!answer.ok) return answer.code;
    notify.action("Copy saved. Your changes to this file are still unsaved.");
    return null;
  }, false);
}

/** Buang suntingan lalu baca lagi dari disk. */
export function reloadEdit(tabId: string) {
  const internal = internals.get(tabId);
  if (!internal) return;
  discardEdit(tabId);
  void startEdit(tabId, internal.path, internal.conversationId);
}

/** Dipanggil saat FileTab membaca isi baru dari disk. Tanpa suntingan: muat ulang; dengan suntingan: berhenti dan tanya. */
export async function diskContent(tabId: string, bytes: Uint8Array<ArrayBuffer>) {
  const internal = internals.get(tabId);
  if (!internal) return;
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const state = states.get(tabId);
  if (internals.get(tabId) !== internal || !state || "refused" in state || state.saving || hash === internal.hash) return;
  if (state.dirty) patch(tabId, { problem: "changed" });
  else reloadEdit(tabId);
}

/** Tutup mode edit; dengan suntingan, `proceed` menunggu jawaban dialog. */
export function finishEdit(tabId: string, proceed: () => void = () => undefined): boolean {
  const state = states.get(tabId);
  if (state && "dirty" in state && state.dirty) {
    pending = { tabId, name: state.name, proceed };
    emit();
    return false;
  }
  discardEdit(tabId);
  return true;
}

export async function answerClose(choice: "save" | "discard" | "cancel") {
  const asked = pending;
  if (!asked) return;
  pending = null;
  emit();
  if (choice === "cancel") return;
  if (choice === "save" && !(await saveEdit(asked.tabId))) {
    notify.error(`Could not save ${asked.name}. The tab stays open with your changes.`);
    return;
  }
  discardEdit(asked.tabId);
  asked.proceed();
}

// Satu penjaga untuk semua jalur tutup tab (34.19d).
setCloseGuard((tabIds, proceed) => {
  const dirty = tabIds.find((id) => {
    const state = states.get(id);
    return state && "dirty" in state && state.dirty;
  });
  if (dirty) return !finishEdit(dirty, proceed);
  tabIds.forEach((id) => states.has(id) && discardEdit(id));
  return false;
});

// Proses utama menanyakan ini sebelum Quit: suntingan yang belum disimpan tidak hilang diam-diam.
if (typeof window !== "undefined") window.__worksUnsaved = unsavedCount;
