/** Isi tab `file-preview`: kode, teks, Markdown, CSV (34.18b-1), gambar, PDF, dan Office (34.18b-2). */
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import {
  Ellipsis,
  File,
  FileX,
  FolderLock,
  Loader2,
  Lock,
  Maximize,
  MessageSquarePlus,
  Minus,
  Plus,
  RotateCw,
  Scan,
  TableOfContents,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { ChatDiffView } from "@/components/chat-diff-view";
import { FileLinkScope } from "@/components/chat-file-link";
import { ChatTablePreview } from "@/components/chat-table-preview";
import { copyText } from "@/components/file-preview/copy-text";
import { EditActions } from "@/components/file-preview/edit-actions";
import { markdownDoc } from "@/components/file-preview/doc-markdown";
import { FindInFile } from "@/components/file-preview/find-in-file";
import { Outline } from "@/components/file-preview/outline";
import { PAGE_CHARS, remember, remembered, type Banner, type Data, type Mode } from "@/components/file-preview/remembered";
import { VersionsDialog } from "@/components/file-preview/versions-dialog";
import { CodeViewer, ImageViewer, MarkdownViewer, PdfViewer, ZOOM_STEPS } from "@/components/file-preview/viewers";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select } from "@/components/ui/select";
import { addFileToChat, MAX_ADD_FILE } from "@/lib/add-to-chat";
import { apiJson, type FileMedia, type FileRefusal, type FileWriteRefusal } from "@/lib/api";
import { invertRestoreDiff } from "@/lib/checkpoint-preview";
import { checkpointsApi, type CheckpointTurn } from "@/lib/checkpoints-api";
import type { CsvSaveRefusal } from "@/lib/csv-document";
import { useLineRequest, samePath, setTabGone } from "@/lib/file-preview";
import { getActiveRuntimeKey, getConversationRuntime } from "@/lib/chat-store";
import { formatBytes } from "@/lib/compress";
import { discardEdit, diskContent, refuseEdit, reloadEdit, saveEdit, saveEditCopy, startEdit, useEditState, type EditRefusal } from "@/lib/docx-edit";
import { getWorkspaceLayout, keepWorkspaceTab } from "@/lib/workspace/store";
import { notify } from "@/lib/notify";
import type { CodeThemeMode } from "@/lib/code-themes";
import { PreviewThemeContext, useShowLineNumbers } from "@/lib/use-code-theme";
import { cn } from "@/lib/utils";
import type { WorkspaceTab } from "@/lib/workspace";

const ChatOfficePreview = lazy(() => import("@/components/chat-office-preview").then((module) => ({ default: module.ChatOfficePreview })));

const MAX_TABLE_BYTES = 5 * 1024 * 1024;
const OOXML = "application/vnd.openxmlformats-officedocument.";
const MIME: Record<FileMedia, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  pdf: "application/pdf",
  docx: `${OOXML}wordprocessingml.document`,
  xlsx: `${OOXML}spreadsheetml.sheet`,
  pptx: `${OOXML}presentationml.presentation`,
};
/** Sama dengan `mediaByName` di proses utama: ekstensi ini tanpa `media` berarti isinya tidak cocok. */
const MEDIA_NAME = /\.(png|jpe?g|gif|webp|avif|bmp|pdf|docx|xlsx|pptx)$/i;
/** Sama dengan daftar `openFile` di proses utama. */
const OPENABLE = /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|rtf|json|log|png|jpe?g|gif|webp|bmp)$/i;

/** Pilihan tampilan yang berlaku untuk semua tab berkas. Hanya satu tab berkas terpasang pada satu waktu. */
function useViewFlag(key: string) {
  const [on, setOn] = useState(() => localStorage.getItem(key) === "1");
  const change = (next: boolean) => {
    localStorage.setItem(key, next ? "1" : "0");
    setOn(next);
  };
  return [on, change] as const;
}

const PREVIEW_THEME_KEY = "works.filePreviewTheme";
const PREVIEW_THEME_EVENT = "works:file-preview-theme";
const readPreviewTheme = (): CodeThemeMode | null => {
  const value = localStorage.getItem(PREVIEW_THEME_KEY);
  return value === "light" || value === "dark" ? value : null;
};
const onPreviewTheme = (notify: () => void) => {
  window.addEventListener(PREVIEW_THEME_EVENT, notify);
  return () => window.removeEventListener(PREVIEW_THEME_EVENT, notify);
};

/** Tema isi berkas (34.18e), dipakai bersama semua tab: split view menampilkan dua sekaligus. null = ikut Works. */
function usePreviewTheme() {
  const theme = useSyncExternalStore(onPreviewTheme, readPreviewTheme);
  const change = (next: string) => {
    if (next === "light" || next === "dark") localStorage.setItem(PREVIEW_THEME_KEY, next);
    else localStorage.removeItem(PREVIEW_THEME_KEY);
    window.dispatchEvent(new Event(PREVIEW_THEME_EVENT));
  };
  return [theme, change] as const;
}

type View = { status: "loading" } | { status: "refused"; code: FileRefusal } | { status: "ready"; data: Data; banner?: Banner };

const EDIT_REFUSED: Partial<Record<EditRefusal, string>> = {
  read_only: "This document can only be viewed. It may be signed, contain macros, or be marked read-only.",
  denied: "Works isn’t allowed to change this file.",
  forbidden: "Works isn’t allowed to change this file.",
  too_large: "This file is too large to edit.",
  expands_too_much: "This file is too large to edit.",
  locked: "Another app has this file open. Close it there, then try again.",
};
const CSV_REFUSED: Partial<Record<EditRefusal, string>> = {
  unclosed_quote: "This file has a quote that is never closed, so it can only be viewed.",
  failed: "Works can’t read this file’s text encoding, so it can’t be edited.",
  too_large: "CSV files over 5 MB are read-only in Works.",
};
const SAVE_PROBLEM: Partial<Record<FileWriteRefusal | CsvSaveRefusal, string>> = {
  changed: "This file changed on disk since you started editing. Your changes aren’t saved.",
  locked: "Another app has this file open. Your changes aren’t saved.",
  backup_failed: "Works couldn’t back up the original, so nothing was saved.",
  disk_full: "The disk is full. Your changes aren’t saved.",
  read_only: "This file is read-only. Your changes aren’t saved.",
  not_found: "This file is no longer there. Your changes aren’t saved.",
  exists: "That file already exists. While Works is stopped, a copy can only be saved under a new name.",
  encoding: "Some characters can’t be written in this file’s text encoding, so nothing was saved. Save a copy as UTF-8 instead.",
  encoding_unknown: "Works can’t tell which text encoding this file uses, so it wasn’t overwritten. Save a copy instead.",
};

function EditBanner({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-warning-bg px-3 py-1.5 text-footnote">
      <TriangleAlert className="icon-sm shrink-0 text-warning" aria-hidden="true" />
      <span className="min-w-48 flex-1">{text}</span>
      {children}
    </div>
  );
}

/** Editor hidup di `host` milik sesi; di sini hanya ditempel. */
function EditorSlot({ host }: { host: HTMLElement }) {
  // Ref ini dipanggil tiap render; memasang ulang elemen yang sama membuang fokus yang sedang mengetik.
  return <div className="h-full min-h-0 overflow-hidden" ref={(slot) => void (slot && host.parentNode !== slot && slot.appendChild(host))} />;
}

const isAbsolutePath = (path: string) => /^[a-z]:[\\/]/i.test(path) || path.startsWith("/");
const baseName = (path: string) => path.split(/[\\/]/).pop() || path;
const dirName = (path: string) => path.slice(0, path.length - baseName(path).length).replace(/(?<!:)[\\/]$/, "");

function relativeTo(folder: string | null, path: string): string | null {
  if (!folder) return null;
  const root = folder.replace(/[\\/]+$/, "");
  const inside = path.toLowerCase().startsWith(root.toLowerCase()) && /^[\\/]/.test(path.slice(root.length));
  return inside ? path.slice(root.length + 1) : null;
}

export function FileTab({ tab }: { tab: WorkspaceTab }) {
  const filePath = tab.filePath ?? "";
  const key = `${tab.id}\n${filePath}`;
  const files = window.works?.desktop?.files;
  const edit = useEditState(tab.id);
  const session = edit && "host" in edit ? edit : null;
  const refused = edit && "refused" in edit ? edit.refused : null;
  const [conversationId] = useState(() => tab.conversationId ?? getConversationRuntime(getActiveRuntimeKey()).conversationId ?? null);
  const [view, setView] = useState<View>(() => {
    const saved = remembered.get(key);
    return saved?.data ? { status: "ready", data: saved.data, banner: saved.banner } : { status: "loading" };
  });
  const [mode, setMode] = useState<Mode | undefined>(() => remembered.get(key)?.mode);
  const [limit, setLimit] = useState(() => remembered.get(key)?.limit ?? PAGE_CHARS);
  const [workFolder, setWorkFolder] = useState<string | null>(null);
  const [turns, setTurns] = useState<CheckpointTurn[]>([]);
  const [diff, setDiff] = useState<{ id: number; text?: string; message?: string } | null>(null);
  const [watchPath, setWatchPath] = useState<string | null>(null);
  const [watchFailed, setWatchFailed] = useState(false);
  const [watchAttempt, setWatchAttempt] = useState(0);
  const [note, setNote] = useState("");
  const [reloading, setReloading] = useState(false);
  const [wrongPick, setWrongPick] = useState(false);
  const sequence = useRef(0);
  const noteTimer = useRef<number | undefined>(undefined);
  const bodyRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [finding, setFinding] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const findFromMenu = useRef(false);
  const [outline, setOutline] = useState(() => remembered.get(key)?.outline ?? false);
  const [zoom, setZoom] = useState<number | null>(() => remembered.get(key)?.zoom ?? null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [broken, setBroken] = useState<Blob | null>(null);
  const [object, setObject] = useState<{ blob: Blob; url: string } | null>(null);
  const showLineNumbers = useShowLineNumbers();
  const [wrap, setWrap] = useViewFlag("works.fileWrap");
  const [frontMatter, setFrontMatter] = useViewFlag("works.fileFrontMatter");
  const [previewTheme, setPreviewTheme] = usePreviewTheme();
  const docPath = view.status === "ready" ? view.data.path : null;
  // Objek stabil: identitas baru membuat ChatMarkdown memasang ulang semua gambar.
  const doc = useMemo(() => (docPath ? markdownDoc(docPath, conversationId) : undefined), [docPath, conversationId]);

  const flash = useCallback((text: string) => {
    setNote(text);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(""), 1500);
  }, []);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);

  const load = useCallback(async () => {
    if (!files) return;
    const turn = ++sequence.current;
    const [folder, changes] = conversationId
      ? await Promise.all([
          apiJson<{ work_folder: string | null }>(`/api/conversations/${encodeURIComponent(conversationId)}/work-folder`)
            .then((answer) => answer.work_folder)
            .catch(() => null),
          checkpointsApi.list(conversationId).catch(() => []),
        ])
      : [null, []];
    const path = isAbsolutePath(filePath) ? filePath : folder ? `${folder.replace(/[\\/]+$/, "")}\\${filePath.replace(/^\.[\\/]/, "").replace(/\//g, "\\")}` : filePath;
    const answer = await files.read(path, conversationId).catch(() => ({ ok: false as const, code: "unreadable" as const }));
    if (turn !== sequence.current) return;
    setWorkFolder(folder);
    setTurns(changes ?? []);
    if (answer.ok) {
      const before = remembered.get(key)?.data;
      // Berkas yang sama: pertahankan byte lama supaya penampil tidak dimuat ulang (PDF kembali ke halaman 1).
      const same = before?.path === answer.path && before.size === answer.size && before.mtimeMs === answer.mtimeMs;
      const data: Data = {
        path: answer.path,
        size: answer.size,
        mtimeMs: answer.mtimeMs,
        binary: answer.binary,
        content: answer.content,
        media: answer.media,
        bytes: (same && before.bytes) || answer.bytes,
        granted: answer.granted,
      };
      remember(key, { data, banner: undefined });
      setView({ status: "ready", data });
      setWatchPath(data.path);
      return;
    }
    const saved = remembered.get(key)?.data;
    // Izin dicabut atau jadi rahasia: isi lama tidak boleh tetap tampil.
    const keep: Banner | null = !saved
      ? null
      : answer.code === "not_found"
        ? "deleted"
        : ["changed", "unreadable", "unavailable"].includes(answer.code)
          ? "stale"
          : null;
    if (keep) {
      remember(key, { banner: keep });
      setView({ status: "ready", data: saved!, banner: keep });
      return;
    }
    remembered.delete(key);
    setWatchPath(null);
    setView({ status: "refused", code: answer.code });
  }, [conversationId, filePath, files, key]);

  useEffect(() => {
    void load();
    return () => {
      sequence.current += 1;
    };
  }, [load]);

  useEffect(() => {
    if (!files || !watchPath) return;
    let id: number | null = null;
    let closed = false;
    const off = files.onChanged((changed) => {
      if (changed === id) void load();
    });
    void files
      .watch(watchPath, conversationId)
      .catch(() => ({ ok: false as const, code: "unavailable" as const }))
      .then((answer) => {
        if (closed) {
          if (answer.ok) void files.unwatch(answer.id);
          return;
        }
        if (answer.ok) id = answer.id;
        setWatchFailed(!answer.ok);
      });
    return () => {
      closed = true;
      off();
      if (id !== null) void files.unwatch(id);
    };
  }, [files, watchPath, watchAttempt, conversationId, load]);

  const data = view.status === "ready" ? view.data : null;
  const banner = view.status === "ready" ? view.banner : undefined;
  const fullPath = data?.path ?? (isAbsolutePath(filePath) || !workFolder ? filePath : `${workFolder}\\${filePath}`);
  const name = baseName(fullPath);
  const extension = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  const baseModes: Mode[] = ["md", "markdown"].includes(extension) ? ["source", "preview"] : ["csv", "tsv"].includes(extension) ? ["source", "table"] : ["source"];
  const text = data && !data.binary ? (data.content ?? "") : null;
  // Checkpoint terbaru yang isinya masih berbeda. Berkas ditolak atau rahasia tidak pernah memperlihatkan diff.
  const changed = turns.flatMap((turn) => turn.files).find((file) => file.status !== "unchanged" && (samePath(file.path, fullPath) || samePath(file.path, filePath)));
  const gone = view.status === "refused" && view.code === "not_found";
  const deleted = gone || banner === "deleted";
  useEffect(() => {
    if (view.status !== "loading") setTabGone(key, deleted);
  }, [key, deleted, view.status]);
  const modes: Mode[] = changed && (text !== null || gone) ? [...baseModes, "changes"] : baseModes;
  const request = useLineRequest(key);
  // Permintaan baris yang baru memaksa Source sekali; sesudahnya pilihan tampilan bebas lagi.
  const jumping = request !== null && request.seq !== remembered.get(key)?.lineSeq;
  const wanted: Mode | undefined = jumping ? (request.changes ? "changes" : "source") : mode;
  const activeMode = wanted && modes.includes(wanted) ? wanted : baseModes[baseModes.length - 1]!;
  const marked = useMemo(() => (request?.line ? [request.line] : undefined), [request]);
  const changeId = activeMode === "changes" ? changed?.id : undefined;
  const mtime = data?.mtimeMs;

  useEffect(() => {
    if (changeId === undefined) return;
    let closed = false;
    void checkpointsApi
      .diff(changeId)
      .then((answer) => {
        if (closed) return;
        if (answer.binary) return setDiff({ id: changeId, message: "No preview for binary files." });
        if (!answer.diff) return setDiff({ id: changeId, message: answer.truncated ? "This file is too large to preview." : "No preview available." });
        setDiff({ id: changeId, text: invertRestoreDiff(answer.diff).trimEnd() });
      })
      .catch(() => !closed && setDiff({ id: changeId, message: "Couldn't load the changes." }));
    return () => {
      closed = true;
    };
  }, [changeId, mtime]);
  const shownDiff = diff && diff.id === changeId ? diff : null;
  const relativePath = relativeTo(workFolder, fullPath);
  const openable = OPENABLE.test(name);
  const media = data?.media;
  const bytes = data?.bytes;
  const blob = useMemo(() => (media && bytes ? new Blob([bytes], { type: MIME[media] }) : null), [media, bytes]);
  // `.csv` digambar seperti di Excel; TSV dan berkas besar tetap tabel sederhana.
  const csvBlob = useMemo(
    () => (extension === "csv" && text !== null && data!.size <= MAX_TABLE_BYTES ? new Blob([text]) : null),
    [extension, text, data],
  );
  const office = media === "docx" || media === "xlsx" || media === "pptx" ? media : null;
  const image = !!media && !office && media !== "pdf";
  const url = object && object.blob === blob ? object.url : null;
  const attachment = text !== null ? () => new Blob([text], { type: "text/plain" }) : blob ? () => blob : null;

  // URL objek hidup selama isinya tampil: dilepas saat isi berganti atau tab ditutup.
  useEffect(() => {
    if (!blob || office) return;
    const next = URL.createObjectURL(blob);
    setObject({ blob, url: next });
    return () => URL.revokeObjectURL(next);
  }, [blob, office]);

  // Gulir dipulihkan saat tab dibuka lagi; muat ulang tidak mengganti elemen penggulir.
  const scroller = () => bodyRef.current?.querySelector<HTMLElement>("[data-table-preview] > div") ?? bodyRef.current;
  const ready = view.status === "ready";
  useLayoutEffect(() => {
    const element = scroller();
    if (ready && element) element.scrollTop = remembered.get(key)?.scrollTop ?? 0;
  }, [ready, activeMode, key]);
  // Sesudah pemulihan gulir di atas, supaya baris yang diminta yang menang.
  useLayoutEffect(() => {
    if (!ready || !request || request.seq === remembered.get(key)?.lineSeq) return;
    const next: Mode = request.changes ? "changes" : "source";
    remember(key, { lineSeq: request.seq, mode: next });
    setMode(next);
    if (request.line) bodyRef.current?.querySelector(`[data-line="${request.line}"]`)?.scrollIntoView?.({ block: "center" });
  }, [ready, request, key]);

  const reload = async () => {
    setReloading(true);
    await load();
    if (watchFailed) setWatchAttempt((count) => count + 1);
    setReloading(false);
    flash("Reloaded");
  };
  const copyPath = (value: string) => void copyText(value).then((ok) => (ok ? flash("Path copied") : notify.error("Could not copy the path.")));
  const openWith = async () => {
    const error = await window.works?.desktop?.openFile(fullPath, conversationId).catch(() => "failed");
    if (error) notify.error("Could not open the file.");
  };
  const reveal = async () => {
    const error = await window.works?.desktop?.openFolder(dirName(fullPath)).catch(() => "failed");
    if (error) notify.error("Could not open the folder.");
  };
  const choose = async () => {
    const answer = await files?.pick();
    if (!answer?.ok) {
      if (answer && answer.code !== "canceled") notify.error("Works can’t open that file.");
      return;
    }
    const wanted = isAbsolutePath(filePath) ? filePath : fullPath;
    const same = answer.path.toLowerCase() === wanted.replace(/\//g, "\\").toLowerCase();
    setWrongPick(!same);
    if (same) await load();
  };

  const stopShowing = async () => {
    try {
      await files!.revoke(data!.path);
    } catch {
      return notify.error("Could not stop showing this file.");
    }
    remembered.delete(key); // juga bila berkasnya sudah hilang: versi terakhir tidak boleh tetap tampil
    await load();
  };
  const changeZoom = (next: number | null) => {
    remember(key, { zoom: next });
    setZoom(next);
  };
  const stepZoom = (direction: 1 | -1) => {
    const shown = bodyRef.current?.querySelector("img")?.clientWidth ?? 0;
    const current = zoom ?? (size ? (shown / size.w) * 100 : 100);
    const steps = direction === 1 ? [...ZOOM_STEPS] : [...ZOOM_STEPS].reverse();
    const next = steps.find((step) => (step - current) * direction > 0.5);
    if (next) changeZoom(next);
  };
  const external = (
    <Button variant="secondary" size={28} onClick={() => void (openable ? openWith() : reveal())}>
      {openable ? "Open with default app" : "Show in File Explorer"}
    </Button>
  );
  const loading = (label: string) => (
    <div role="status" className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground">
      <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      {label}
    </div>
  );

  const tryAgain = (
    <Button variant="secondary" size={28} onClick={() => void reload()}>
      Try again
    </Button>
  );

  let body: ReactNode;
  if (!files) {
    body = <Notice icon={File} title="Open Works on this computer to see this file." />;
  } else if (view.status === "loading") {
    body = loading("Loading file…");
  } else if (changeId !== undefined && !session) {
    body = !shownDiff ? (
      loading("Loading changes…")
    ) : shownDiff.text ? (
      <ChatDiffView diff={shownDiff.text} wrap={wrap} label="Changes by Works" maxHeight="none" className="rounded-none! border-0!" />
    ) : (
      <Notice icon={File} title={shownDiff.message!} />
    );
  } else if (view.status === "refused") {
    if (view.code === "denied") {
      body = (
        <Notice icon={FolderLock} title="This file is outside your folders" text="Choose the file yourself to let Works show it. Works can’t change it.">
          {wrongPick && <p role="alert" className="w-full text-footnote text-warning">{`You chose a different file. Choose ${name}.`}</p>}
          <Button variant="primary" size={28} onClick={() => void choose()}>
            Choose file…
          </Button>
        </Notice>
      );
    } else if (view.code === "forbidden") {
      body = <Notice icon={Lock} title="This file may contain secrets" text="Works does not show keys, certificates, or .env files." />;
    } else if (view.code === "not_found") {
      body = (
        <Notice icon={FileX} title="File not found" text={fullPath}>
          {tryAgain}
        </Notice>
      );
    } else if (view.code === "too_large" || view.code === "expands_too_much") {
      // Angka sama dengan MEDIA_LIMITS di proses utama.
      const limit = /\.(docx|xlsx|pptx)$/i.test(name) ? "Works shows Office files up to 25 MB." : "Works shows files up to 50 MB.";
      body = (
        <Notice icon={File} title="This file is too large to show" text={view.code === "expands_too_much" ? "It has too much content to show here." : limit}>
          {external}
          {tryAgain}
        </Notice>
      );
    } else {
      const reason = view.code === "not_file" ? "This path is not a file." : view.code === "invalid_path" ? "Works can’t read this path." : "Works couldn’t read the file.";
      body = (
        <Notice icon={TriangleAlert} title="Unable to load file" text={reason}>
          {tryAgain}
        </Notice>
      );
    }
  } else if (image && broken === blob) {
    body = (
      <Notice icon={TriangleAlert} title="This file is damaged" text="Works couldn’t show this image.">
        {external}
      </Notice>
    );
  } else if (image) {
    body = url ? (
      <ImageViewer
        src={url}
        alt={name}
        width={zoom === null || !size ? undefined : `${Math.round((size.w * zoom) / 100)}px`}
        onSize={setSize}
        onError={() => setBroken(blob)}
        className={zoom === null ? "h-full min-h-0 rounded-none border-0" : "w-max min-w-full rounded-none border-0"}
      />
    ) : (
      loading("Loading file…")
    );
  } else if (media === "pdf") {
    body = url ? <PdfViewer url={url} page={1} title={name} className="min-h-0 rounded-none border-0" /> : loading("Loading file…");
  } else if (session) {
    body = <EditorSlot host={session.host} />;
  } else if (office) {
    body = (
      <Suspense fallback={loading("Preparing Office preview…")}>
        <ChatOfficePreview
          blob={blob!}
          kind={office}
          name={name}
          downloadAction={external}
          errorText="This file could not be previewed. It may be damaged or password protected."
          initialSheet={remembered.get(key)?.sheet}
          onSheetChange={(sheet) => remember(key, { sheet })}
          onOpenApp={openable ? () => void openWith() : undefined}
        />
      </Suspense>
    );
  } else if (text === null) {
    const reason = MEDIA_NAME.test(name) ? `It is damaged, or its content does not match the .${extension} extension.` : "It is not a text file, so Works can’t show it in this tab.";
    body = (
      <Notice icon={File} title="This file can’t be shown here" text={reason}>
        {external}
      </Notice>
    );
  } else if (activeMode === "table") {
    const table = (
      <div className="h-full [&_[data-table-preview]]:rounded-none [&_[data-table-preview]]:border-0">
        <ChatTablePreview text={data!.size > MAX_TABLE_BYTES ? undefined : text} name={name} />
      </div>
    );
    // Kanvas tidak bisa dicari, jadi Find in file kembali ke tabel teks.
    body = csvBlob && !finding ? (
      <Suspense fallback={loading("Preparing Office preview…")}>
        <ChatOfficePreview
          blob={csvBlob}
          kind="csv"
          name={name}
          downloadAction={external}
          fallback={table}
          onOpenApp={openable ? () => void openWith() : undefined}
        />
      </Suspense>
    ) : (
      table
    );
  } else {
    // Potongan diperpanjang sampai baris yang diminta.
    const shown = text.slice(0, Math.max(limit, request?.line ? text.split("\n", request.line).join("\n").length : 0));
    body = (
      <>
        {["md", "markdown"].includes(extension) ? (
          <FileLinkScope conversationId={conversationId}>
          <MarkdownViewer
            doc={doc}
            wrap={wrap}
            frontMatter={frontMatter}
            text={shown}
            name={name}
            lineNumbers={showLineNumbers}
            source={activeMode === "source"}
            highlightLines={marked}
            className={activeMode === "source" ? "max-w-none rounded-none border-0!" : "max-w-190 border-0! px-8.5 pt-6.5 pb-15 @max-[600px]:p-5"}
          />
          </FileLinkScope>
        ) : (
          <CodeViewer wrap={wrap} text={shown} name={name} lineNumbers={showLineNumbers} highlightLines={marked} className="max-w-none rounded-none border-0!" />
        )}
        {text.length > shown.length && (
          <div data-find-skip="" className="flex justify-center p-3">
            <Button
              variant="secondary"
              size={28}
              onClick={() => {
                remember(key, { limit: shown.length + PAGE_CHARS });
                setLimit(shown.length + PAGE_CHARS);
              }}
            >
              Show more
            </Button>
          </div>
        )}
      </>
    );
  }

  const searchable = !!files && ((view.status === "ready" && text !== null) || changeId !== undefined);
  const markdown = ["md", "markdown"].includes(extension);
  const outlineReady = markdown && view.status === "ready" && text !== null && activeMode === "preview";
  const changeOutline = (next: boolean) => {
    remember(key, { outline: next });
    setOutline(next);
  };
  const findInput = () => rootRef.current?.querySelector<HTMLInputElement>('[role="search"] input');
  const openFind = () => {
    setFinding(true);
    findInput()?.select();
    findInput()?.focus();
  };
  const closeFind = () => {
    setFinding(false);
    rootRef.current?.focus({ preventScroll: true });
  };
  const changeMode = (next: Mode) => {
    remember(key, { mode: next, scrollTop: 0 });
    setMode(next);
  };
  // Isi di disk berbeda dari yang disunting: diperiksa tiap kali FileTab membaca byte baru. Byte yang diingat saat tab
  // dipasang lagi bisa lebih lama dari yang disunting, jadi tidak dibandingkan (bisa memuat ulang tanpa henti).
  const mountedBytes = useRef(bytes);
  useEffect(() => {
    if ((media === "docx" || extension === "csv") && bytes && bytes !== mountedBytes.current) void diskContent(tab.id, bytes);
  }, [bytes, extension, media, tab.id]);
  const editable = media === "docx" || (extension === "csv" && (!!bytes || (data?.size ?? 0) > MAX_TABLE_BYTES));
  const beginEdit = () => {
    keepWorkspaceTab(getWorkspaceLayout().activeGroupId, tab.id);
    if (extension === "csv" && data!.size > MAX_TABLE_BYTES) return refuseEdit(tab.id, "too_large");
    void startEdit(tab.id, data!.path, conversationId);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Editor punya cari dan pintasannya sendiri.
    if (event.defaultPrevented || session?.host.contains(event.target as Node)) return;
    const ctrl = (event.ctrlKey || event.metaKey) && !event.altKey;
    const pressed = event.key.toLowerCase();
    if (ctrl && !event.shiftKey && pressed === "f" && searchable) openFind();
    else if (event.key === "Escape" && finding) closeFind();
    else if (ctrl && event.shiftKey && pressed === "v" && markdown && text !== null && !(event.target instanceof HTMLInputElement)) {
      changeMode(activeMode === "preview" ? "source" : "preview");
      // Elemen yang berfokus bisa hilang bersama tampilan lama; pintasan harus tetap hidup.
      rootRef.current?.focus({ preventScroll: true });
    }
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const reloadLabel = watchFailed ? "Reload from disk · auto-reload paused" : "Reload from disk";

  return (
    // tabIndex -1: klik di isi memberi fokus ke tab, supaya pintasan hanya berlaku di sini.
    <div ref={rootRef} tabIndex={-1} onKeyDown={onKeyDown} className="@container flex h-full min-h-0 flex-1 flex-col bg-background outline-none">
      <div className="flex h-10 shrink-0 items-center gap-0.5 border-b border-border pr-2 pl-2">
        <Button variant="plain" size={28} aria-label={`Copy path ${fullPath}`} title={fullPath} onClick={() => copyPath(fullPath)} className="min-w-0 justify-start gap-0 font-mono text-footnote font-normal">
          <span className="truncate text-muted-foreground">{fullPath.slice(0, fullPath.length - name.length)}</span>
          <span className="shrink-0 text-foreground">{name}</span>
        </Button>
        <span aria-live="polite" className="shrink-0 px-1 text-footnote text-muted-foreground">
          {note}
        </span>
        <span className="flex-1" />
        <IconButton label={reloadLabel} size={28} showTooltip disabled={!files} onClick={() => void reload()}>
          <RotateCw className={`icon-md ${reloading ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
        </IconButton>
        <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
        {(editable || session) && <EditActions tabId={tab.id} session={session} onEdit={beginEdit} />}
        {!session && modes.length > 1 && (text !== null || gone) && (
          <Select
            aria-label="View"
            size="sm"
            className="mr-1 w-auto shrink-0"
            value={activeMode}
            options={modes.map((value) => ({ value, label: MODE_LABELS[value] }))}
            onValueChange={(next) => changeMode(next as Mode)}
          />
        )}
        {markdown && text !== null && (
          <IconButton label={outlineReady ? "Outline" : "Outline is available in Preview"} size={28} showTooltip disabled={!outlineReady} aria-pressed={outlineReady ? outline : undefined} onClick={() => changeOutline(!outline)}>
            <TableOfContents className="icon-md" aria-hidden="true" />
          </IconButton>
        )}
        {attachment && (
          <Button
            variant="secondary"
            size={28}
            className="shrink-0"
            disabled={data!.size > MAX_ADD_FILE}
            title={data!.size > MAX_ADD_FILE ? "Too large to attach (over 1 MB)." : "Add to chat"}
            onClick={() => addFileToChat(attachment(), name)}
          >
            <MessageSquarePlus className="icon-sm" aria-hidden="true" />
            <span className="@max-[600px]:sr-only">Add to chat</span>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <IconButton label="More actions" size={28}>
              <Ellipsis className="icon-md" aria-hidden="true" />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onCloseAutoFocus={(event) => {
              if (!findFromMenu.current) return;
              findFromMenu.current = false;
              event.preventDefault();
              findInput()?.focus();
            }}
          >
            <DropdownMenuItem disabled={!files || !isAbsolutePath(fullPath)} onSelect={() => void reveal()}>
              Show in File Explorer
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => copyPath(fullPath)}>Copy path</DropdownMenuItem>
            {shownDiff?.text && (
              <DropdownMenuItem onSelect={() => void copyText(shownDiff.text!).then((ok) => (ok ? flash("Changes copied") : notify.error("Could not copy the changes.")))}>Copy changes</DropdownMenuItem>
            )}
            <DropdownMenuItem disabled={!relativePath} onSelect={() => copyPath(relativePath!)}>
              Copy relative path
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!files || !openable || !data} onSelect={() => void openWith()}>
              Open with default app
            </DropdownMenuItem>
            {(media === "docx" || extension === "csv") && files?.versions && data && !deleted && (
              <DropdownMenuItem onSelect={() => setVersionsOpen(true)}>Previous versions…</DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!files} onSelect={() => void reload()}>
              Reload from disk
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!searchable}
              onSelect={() => {
                findFromMenu.current = true;
                openFind();
              }}
            >
              Find in file
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={wrap} onCheckedChange={setWrap}>
              Word wrap
            </DropdownMenuCheckboxItem>
            {markdown && (
              <DropdownMenuCheckboxItem checked={frontMatter} onCheckedChange={setFrontMatter}>
                Front matter
              </DropdownMenuCheckboxItem>
            )}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Preview theme</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup value={previewTheme ?? "works"} onValueChange={setPreviewTheme}>
                  <DropdownMenuRadioItem value="works">Same as Works</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {data?.granted && <DropdownMenuItem onSelect={() => void stopShowing()}>Stop showing this file</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
        {versionsOpen && data && (
          <VersionsDialog tabId={tab.id} path={data.path} conversationId={conversationId} onClose={() => setVersionsOpen(false)} onRestored={() => void load()} />
        )}
      </div>

      {banner && (
        <div role="status" className="flex shrink-0 items-center gap-2 border-b border-border bg-warning-bg px-3 py-1.5 text-footnote">
          <TriangleAlert className="icon-sm shrink-0 text-warning" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {banner === "deleted"
              ? "This file was deleted from disk. You see the last version that Works read."
              : "Works couldn’t reload this file. You see the last version that Works read."}
          </span>
          <Button variant="plain" size={24} onClick={() => void reload()}>
            Try again
          </Button>
        </div>
      )}

      {refused && (
        <EditBanner text={(extension === "csv" ? CSV_REFUSED[refused] : undefined) ?? (refused === "failed" ? "The editor couldn’t open this file. It may be damaged or password protected." : EDIT_REFUSED[refused] ?? "Works couldn’t open this file for editing.")}>
          <Button variant="plain" size={24} onClick={() => discardEdit(tab.id)}>
            Dismiss
          </Button>
        </EditBanner>
      )}
      {session?.problem && (
        <EditBanner text={SAVE_PROBLEM[session.problem] ?? "Works couldn’t save this file. Your changes are still here."}>
          {session.problem === "changed" && (
            <Button variant="plain" size={24} disabled={session.saving} onClick={() => reloadEdit(tab.id)}>
              Reload
            </Button>
          )}
          <Button variant="plain" size={24} disabled={session.saving} onClick={() => void saveEditCopy(tab.id)}>
            Save a copy
          </Button>
          {session.problem !== "encoding" && session.problem !== "encoding_unknown" && (
            <Button variant="plain" size={24} disabled={session.saving} onClick={() => void saveEdit(tab.id, session.problem === "changed")}>
              {session.problem === "changed" ? "Overwrite" : "Try again"}
            </Button>
          )}
        </EditBanner>
      )}
      {session?.hidden && <p className="shrink-0 border-b border-border px-3 py-1 text-footnote text-muted-foreground">{`${session.hidden} don’t show while editing. Saving keeps them.`}</p>}

      {/* Hanya isi berkas yang memakai tema pratinjau (34.18e); bar, banner, dan menu tetap tema Works. */}
      <PreviewThemeContext.Provider value={previewTheme}>
        <div
          data-theme={previewTheme ?? undefined}
          className={cn("relative flex min-h-0 flex-1", previewTheme && "bg-background text-foreground")}
          style={previewTheme ? { colorScheme: previewTheme } : undefined}
        >
        <div
          ref={bodyRef}
          className="min-h-0 min-w-0 flex-1 overflow-auto"
          onScrollCapture={(event) => {
            if (event.target === scroller()) remember(key, { scrollTop: (event.target as HTMLElement).scrollTop });
          }}
          // Jaring pengaman: `<a>` relatif yang lolos (mis. hyperlink di dokumen Office) tidak boleh memindahkan jendela aplikasi.
          onClickCapture={(event) => {
            const href = (event.target as HTMLElement).closest("a")?.getAttribute("href");
            if (href && !/^(https?:|mailto:|#)/i.test(href)) event.preventDefault();
          }}
        >
          {body}
        </div>
        {outline && outlineReady && <Outline root={bodyRef} onClose={() => changeOutline(false)} />}
        {finding && searchable && <FindInFile root={bodyRef} onClose={closeFind} />}
        </div>
      </PreviewThemeContext.Provider>

      {image && url && broken !== blob && (
        <div className="flex h-10 shrink-0 items-center gap-0.5 border-t border-border px-2">
          <IconButton label="Zoom out" size={28} disabled={!size || zoom === ZOOM_STEPS[0]} onClick={() => stepZoom(-1)}>
            <Minus className="icon-md" aria-hidden="true" />
          </IconButton>
          <span className="min-w-11 text-center text-footnote tabular-nums">{zoom === null ? "Fit" : `${zoom}%`}</span>
          <IconButton label="Zoom in" size={28} disabled={!size || zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]} onClick={() => stepZoom(1)}>
            <Plus className="icon-md" aria-hidden="true" />
          </IconButton>
          <IconButton label={zoom === null ? "Actual size" : "Fit to window"} size={28} showTooltip disabled={!size} onClick={() => changeZoom(zoom === null ? 100 : null)}>
            {zoom === null ? <Scan className="icon-md" aria-hidden="true" /> : <Maximize className="icon-md" aria-hidden="true" />}
          </IconButton>
          <span className="min-w-0 flex-1 truncate pl-2 text-footnote tabular-nums text-muted-foreground">
            {size ? `${size.w} × ${size.h} · ${formatBytes(data!.size)}` : ""}
          </span>
        </div>
      )}
    </div>
  );
}

const MODE_LABELS: Record<Mode, string> = { source: "Source", preview: "Preview", table: "Table", changes: "Changes by Works" };

function Notice({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <Icon className="size-8 text-muted-foreground" aria-hidden="true" />
      <p className="text-body font-semibold">{title}</p>
      {text && <p className="max-w-110 text-footnote break-words text-muted-foreground">{text}</p>}
      {children && <div className="mt-2 flex max-w-110 flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}
