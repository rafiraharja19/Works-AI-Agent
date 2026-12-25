// Sesi edit berkas per tab: Word (34.19d) dan CSV (34.19e). Editor hidup di elemen milik sesi, bukan di pohon FileTab: tab yang tidak aktif
// dan pindah halaman melepas FileTab, sedangkan suntingan yang belum disimpan harus bertahan.
import { unzipSync } from "fflate";
import { useSyncExternalStore } from "react";
import type { DesktopFiles, DesktopFileWrites, FileWriteRefusal } from "@/lib/api";
import type { CsvSaveRefusal } from "@/lib/csv-document";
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
  problem: FileWriteRefusal | CsvSaveRefusal | null;
};
/** `failed` = editor tidak bisa membukanya. */
export type EditRefusal = FileWriteRefusal | "failed" | "unclosed_quote";
/** `refused` = kenapa berkas tidak bisa diedit. */
export type EditState = EditSession | { refused: EditRefusal } | null;
export type PendingClose = { tabId: string; name: string; proceed: () => void } | null;

/** `copy`: untuk Save a copy. String = editor sendiri yang menolak menulis. */
type Editor = { save(copy?: boolean): Promise<ArrayBuffer | Uint8Array | CsvSaveRefusal | null>; destroy(): void };
/** Editor di elemennya sendiri, supaya isi baru bisa disiapkan selagi yang lama masih dipakai. */
type Layer = { editor: Editor; element: HTMLDivElement };
type Internal = {
  id: string;
  path: string;
  conversationId: string | null;
  hash: string;
  revision: number;
  current: Layer | null;
  /** Isi baru yang belum siap. */
  next: Layer | null;
  /** Muat ulang terakhir; yang lebih lama diabaikan. */
  turn: number;
  writing: Promise<boolean> | null;
};

const states = new Map<string, Exclude<EditState, null>>();
const internals = new Map<string, Internal>();
const listeners = new Set<() => void>();
let pending: PendingClose = null;

const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const writes = () => window.works?.desktop?.files as (DesktopFiles & DesktopFileWrites) | undefined;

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

function drop(layer: Layer | null) {
  layer?.editor.destroy();
  layer?.element.remove();
}

function destroy(tabId: string) {
  const internal = internals.get(tabId);
  if (!internal) return;
  drop(internal.current);
  drop(internal.next);
  internals.delete(tabId);
}

export const isDirty = (tabId: string) => {
  const state = states.get(tabId);
  return Boolean(state && "dirty" in state && state.dirty);
};

const sha256 = async (bytes: Uint8Array<ArrayBuffer>) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");

type Mount = (host: HTMLElement, name: string, bytes: Uint8Array, events: { onChange(): void; onReady(): void; onFail(code?: EditRefusal): void; onSave(): void }) => Editor;

const loadEditor = async (path: string): Promise<Mount> =>
  (/\.csv$/i.test(path) ? await import("@/components/file-preview/csv-edit-host") : await import("@/components/file-preview/docx-edit-host")).mountEditor;

function mountLayer(mountEditor: Mount, tabId: string, internal: Internal, name: string, data: Uint8Array, events: { ready(layer: Layer): void; fail(layer: Layer, code?: EditRefusal): void }): Layer {
  const element = document.createElement("div");
  element.className = "h-full w-full";
  const alive = () => internals.get(tabId) === internal;
  const layer: Layer = {
    element,
    editor: mountEditor(element, name, data, {
      onChange: () => {
        if (!alive() || internal.current !== layer) return;
        internal.revision++;
        patch(tabId, { dirty: true });
      },
      onReady: () => alive() && events.ready(layer),
      onFail: (code) => alive() && events.fail(layer, code),
      onSave: () => void saveEdit(tabId),
    }),
  };
  return layer;
}

export function refuseEdit(tabId: string, code: EditRefusal = "failed") {
  destroy(tabId);
  states.set(tabId, { refused: code });
  emit();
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
    const mountEditor = await loadEditor(answer.path);
    destroy(tabId);
    const host = document.createElement("div");
    host.className = "relative h-full w-full";
    host.addEventListener("keydown", (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      event.stopPropagation();
      void saveEdit(tabId);
    });
    const internal: Internal = { id: answer.id, path: answer.path, conversationId, hash: answer.hash, revision: 0, current: null, next: null, turn: 0, writing: null };
    internals.set(tabId, internal);
    const name = answer.path.split(/[\\/]/).pop()!;
    states.set(tabId, { host, name, hidden: hiddenInEditor(answer.data), dirty: false, saving: false, problem: null });
    internal.current = mountLayer(mountEditor, tabId, internal, name, answer.data, { ready: () => undefined, fail: (_, code) => refuseEdit(tabId, code) });
    host.append(internal.current.element);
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
function write(tabId: string, send: (internal: Internal, data: Uint8Array, revision: number) => Promise<FileWriteRefusal | null>, resolves = true): Promise<boolean> {
  const internal = internals.get(tabId);
  const editor = internal?.current?.editor;
  if (!internal || !editor || internal.writing) return Promise.resolve(false);
  const run = async () => {
    patch(tabId, { saving: true });
    let code: EditSession["problem"] = "write_failed";
    // Dicatat sebelum serialisasi: pustaka Word melepas kendali di tengahnya, dan ketikan itu belum tentu ikut byte.
    const revision = internal.revision;
    try {
      // Yang tidak menyelesaikan masalah hanyalah Save a copy.
      const buffer = await editor.save(!resolves);
      if (typeof buffer === "string") code = buffer;
      else if (buffer) code = await send(internal, new Uint8Array(buffer), revision);
    } catch {
      // tetap "write_failed"
    }
    if (internals.get(tabId) !== internal) return false;
    patch(tabId, { saving: false, ...(code === "canceled" || (code === null && !resolves) ? {} : { problem: code }) });
    return code === null;
  };
  internal.writing = run().finally(() => (internal.writing = null));
  return internal.writing;
}

/** `true` = tidak ada lagi yang belum disimpan. */
export async function saveEdit(tabId: string, overwrite = false): Promise<boolean> {
  // Simpan yang sedang berjalan ditunggu dulu: ia belum tentu membawa ketikan terakhir.
  let busy: Promise<boolean> | null | undefined;
  while ((busy = internals.get(tabId)?.writing)) await busy;
  const state = states.get(tabId);
  if (!state || "refused" in state) return false;
  if (!state.dirty && !overwrite) return true;
  const written = await write(tabId, async (internal, data, revision) => {
    const answer = await writes()!.save(internal.id, data, internal.hash, overwrite ? { overwrite } : undefined);
    if (!answer.ok) return answer.code;
    internal.hash = answer.hash;
    if (internal.revision === revision) patch(tabId, { dirty: false });
    return null;
  });
  return written && !isDirty(tabId);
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
  const hash = await sha256(bytes);
  if (internals.get(tabId) !== internal || internal.writing || hash === internal.hash) return;
  await refresh(tabId, internal);
}

/**
 * Editor lama hidup sampai isi baru siap, dan hanya diganti bila tidak ada ketikan sejak keputusan memuat ulang.
 * Byte dari FileTab bisa hasil baca yang mulai sebelum simpan selesai, jadi disk dibaca lagi dulu.
 */
async function refresh(tabId: string, internal: Internal) {
  const files = writes()!;
  const turn = ++internal.turn;
  const revision = internal.revision;
  drop(internal.next);
  internal.next = null;
  const latest = () => internals.get(tabId) === internal && internal.turn === turn;
  const edited = () => isDirty(tabId) || internal.revision !== revision;
  const conflict = () => patch(tabId, { problem: "changed" });

  const disk = await files.read(internal.path, internal.conversationId).catch(() => null);
  if (!disk?.ok || !disk.bytes) return;
  const diskHash = await sha256(disk.bytes);
  if (!latest() || diskHash === internal.hash) return;
  if (edited()) return conflict();

  const answer = await files.edit(internal.path, internal.conversationId).catch(() => null);
  if (!latest()) return;
  if (!answer?.ok || edited()) return conflict();
  const mountEditor = await loadEditor(internal.path);
  const state = states.get(tabId);
  if (!latest() || !state || "refused" in state) return;
  internal.next = mountLayer(mountEditor, tabId, internal, state.name, answer.data, {
    ready: (layer) => {
      if (internal.next !== layer) return;
      internal.next = null;
      if (edited()) {
        drop(layer);
        return conflict();
      }
      drop(internal.current);
      internal.current = layer;
      internal.id = answer.id;
      internal.hash = answer.hash;
      layer.element.className = "h-full w-full";
      patch(tabId, { hidden: hiddenInEditor(answer.data), problem: null });
    },
    fail: (layer, code) => {
      if (internal.current !== layer && internal.next !== layer) return;
      if (!edited()) return refuseEdit(tabId, code);
      drop(layer);
      internal.next = null;
      conflict();
    },
  });
  // Tak terlihat tetapi tetap berukuran, supaya editor bisa menata halamannya.
  internal.next.element.className = "invisible absolute inset-0";
  state.host.append(internal.next.element);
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
    notify.error(`Not all changes to ${asked.name} were saved. The tab stays open.`);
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

// Proses utama menanyakan ini sebelum Quit dan restart: suntingan yang belum disimpan tidak hilang diam-diam.
if (typeof window !== "undefined") {
  window.__worksUnsaved = unsavedCount;
  // Muat ulang: di Electron proses utama yang bertanya (`will-prevent-unload`).
  window.addEventListener("beforeunload", (event) => {
    if (unsavedCount()) event.preventDefault();
  });
}
