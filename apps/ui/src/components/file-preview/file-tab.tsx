/** Isi tab `file-preview` untuk teks: kode, teks, Markdown, dan CSV (34.18b-1). Gambar, PDF, dan Office: 34.18b-2. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  Code,
  Ellipsis,
  Eye,
  File,
  FileX,
  FolderLock,
  Loader2,
  Lock,
  MessageSquarePlus,
  RotateCw,
  Table,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { ChatTablePreview } from "@/components/chat-table-preview";
import { copyText } from "@/components/file-preview/copy-text";
import { PAGE_CHARS, remember, remembered, type Banner, type Data, type Mode } from "@/components/file-preview/remembered";
import { CodeViewer, MarkdownViewer } from "@/components/file-preview/viewers";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { addFileToChat, MAX_ADD_FILE } from "@/lib/add-to-chat";
import { apiJson, type FileRefusal } from "@/lib/api";
import { getActiveRuntimeKey, getConversationRuntime } from "@/lib/chat-store";
import { notify } from "@/lib/notify";
import { useShowLineNumbers } from "@/lib/use-code-theme";
import type { WorkspaceTab } from "@/lib/workspace";

const MAX_TABLE_BYTES = 5 * 1024 * 1024;
/** Sama dengan daftar `openFile` di proses utama. */
const OPENABLE = /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|rtf|json|log|png|jpe?g|gif|webp|bmp)$/i;

type View = { status: "loading" } | { status: "refused"; code: FileRefusal } | { status: "ready"; data: Data; banner?: Banner };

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
  const [conversationId] = useState(() => tab.conversationId ?? getConversationRuntime(getActiveRuntimeKey()).conversationId ?? null);
  const [view, setView] = useState<View>(() => {
    const saved = remembered.get(key);
    return saved?.data ? { status: "ready", data: saved.data, banner: saved.banner } : { status: "loading" };
  });
  const [mode, setMode] = useState<Mode | undefined>(() => remembered.get(key)?.mode);
  const [limit, setLimit] = useState(() => remembered.get(key)?.limit ?? PAGE_CHARS);
  const [workFolder, setWorkFolder] = useState<string | null>(null);
  const [watchPath, setWatchPath] = useState<string | null>(null);
  const [watchFailed, setWatchFailed] = useState(false);
  const [watchAttempt, setWatchAttempt] = useState(0);
  const [note, setNote] = useState("");
  const [reloading, setReloading] = useState(false);
  const [wrongPick, setWrongPick] = useState(false);
  const sequence = useRef(0);
  const noteTimer = useRef<number | undefined>(undefined);
  const bodyRef = useRef<HTMLDivElement>(null);
  const showLineNumbers = useShowLineNumbers();

  const flash = useCallback((text: string) => {
    setNote(text);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(""), 1500);
  }, []);
  useEffect(() => () => window.clearTimeout(noteTimer.current), []);

  const load = useCallback(async () => {
    if (!files) return;
    const turn = ++sequence.current;
    const folder = conversationId
      ? await apiJson<{ work_folder: string | null }>(`/api/conversations/${encodeURIComponent(conversationId)}/work-folder`)
          .then((answer) => answer.work_folder)
          .catch(() => null)
      : null;
    const path = isAbsolutePath(filePath) ? filePath : folder ? `${folder.replace(/[\\/]+$/, "")}\\${filePath.replace(/^\.[\\/]/, "").replace(/\//g, "\\")}` : filePath;
    const answer = await files.read(path, conversationId).catch(() => ({ ok: false as const, code: "unreadable" as const }));
    if (turn !== sequence.current) return;
    setWorkFolder(folder);
    if (answer.ok) {
      const data: Data = { path: answer.path, size: answer.size, binary: answer.binary, content: answer.content };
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
  const modes: Mode[] = ["md", "markdown"].includes(extension) ? ["source", "preview"] : ["csv", "tsv"].includes(extension) ? ["source", "table"] : ["source"];
  const activeMode = mode && modes.includes(mode) ? mode : modes[modes.length - 1];
  const text = data && !data.binary ? (data.content ?? "") : null;
  const relativePath = relativeTo(workFolder, fullPath);
  const openable = OPENABLE.test(name);

  // Gulir dipulihkan saat tab dibuka lagi; muat ulang tidak mengganti elemen penggulir.
  const scroller = () => bodyRef.current?.querySelector<HTMLElement>("[data-table-preview] > div") ?? bodyRef.current;
  const ready = view.status === "ready";
  useLayoutEffect(() => {
    const element = scroller();
    if (ready && element) element.scrollTop = remembered.get(key)?.scrollTop ?? 0;
  }, [ready, activeMode, key]);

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

  const tryAgain = (
    <Button variant="secondary" size={28} onClick={() => void reload()}>
      Try again
    </Button>
  );

  let body: ReactNode;
  if (!files) {
    body = <Notice icon={File} title="Open Works on this computer to see this file." />;
  } else if (view.status === "loading") {
    body = (
      <div role="status" className="flex h-full items-center justify-center gap-2 text-body text-muted-foreground">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Loading file…
      </div>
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
    } else if (view.code === "too_large") {
      body = (
        <Notice icon={File} title="This file is too large to show" text="Works shows files up to 50 MB.">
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
  } else if (text === null) {
    body = (
      <Notice icon={File} title="This file can’t be shown here" text="It is not a text file, so Works can’t show it in this tab.">
        <Button variant="secondary" size={28} onClick={() => void (openable ? openWith() : reveal())}>
          {openable ? "Open with default app" : "Show in File Explorer"}
        </Button>
      </Notice>
    );
  } else if (activeMode === "table") {
    body = (
      <div className="h-full [&_[data-table-preview]]:rounded-none [&_[data-table-preview]]:border-0">
        <ChatTablePreview text={data!.size > MAX_TABLE_BYTES ? undefined : text} name={name} />
      </div>
    );
  } else {
    const shown = text.slice(0, limit);
    body = (
      <>
        {["md", "markdown"].includes(extension) ? (
          <MarkdownViewer
            text={shown}
            name={name}
            lineNumbers={showLineNumbers}
            source={activeMode === "source"}
            className={activeMode === "source" ? "max-w-none rounded-none border-0!" : "max-w-190 border-0! px-8.5 pt-6.5 pb-15 @max-[600px]:p-5"}
          />
        ) : (
          <CodeViewer text={shown} name={name} lineNumbers={showLineNumbers} className="max-w-none rounded-none border-0!" />
        )}
        {text.length > limit && (
          <div className="flex justify-center p-3">
            <Button
              variant="secondary"
              size={28}
              onClick={() => {
                remember(key, { limit: limit + PAGE_CHARS });
                setLimit(limit + PAGE_CHARS);
              }}
            >
              Show more
            </Button>
          </div>
        )}
      </>
    );
  }

  const reloadLabel = watchFailed ? "Reload from disk · auto-reload paused" : "Reload from disk";

  return (
    <div className="@container flex h-full min-h-0 flex-1 flex-col bg-background">
      <div className="flex h-10 shrink-0 items-center gap-0.5 border-b border-border pr-2 pl-2">
        <Button variant="plain" size={28} aria-label={`Copy path ${fullPath}`} title={fullPath} onClick={() => copyPath(fullPath)} className="min-w-0 justify-start font-mono text-footnote font-normal">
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
        {text !== null && modes.length > 1 && (
          <SegmentedControl<Mode>
            label="View"
            variant="pane"
            className="mr-1 shrink-0"
            value={activeMode}
            onChange={(next) => {
              remember(key, { mode: next, scrollTop: 0 });
              setMode(next);
            }}
            options={modes.map((value) => ({ value, ...MODE_META[value] }))}
          />
        )}
        {text !== null && (
          <Button
            variant="secondary"
            size={28}
            className="shrink-0"
            disabled={data!.size > MAX_ADD_FILE}
            title={data!.size > MAX_ADD_FILE ? "Too large to attach (over 1 MB)." : "Add to chat"}
            onClick={() => addFileToChat(new Blob([text], { type: "text/plain" }), name)}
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
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={!files || !isAbsolutePath(fullPath)} onSelect={() => void reveal()}>
              Show in File Explorer
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => copyPath(fullPath)}>Copy path</DropdownMenuItem>
            <DropdownMenuItem disabled={!relativePath} onSelect={() => copyPath(relativePath!)}>
              Copy relative path
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!files || !openable || !data} onSelect={() => void openWith()}>
              Open with default app
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!files} onSelect={() => void reload()}>
              Reload from disk
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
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

      <div
        ref={bodyRef}
        className="min-h-0 flex-1 overflow-auto"
        onScrollCapture={(event) => {
          if (event.target === scroller()) remember(key, { scrollTop: (event.target as HTMLElement).scrollTop });
        }}
        // Tautan relatif di Markdown belum dibuka di sini (34.18d); jangan sampai memindahkan jendela aplikasi.
        onClickCapture={(event) => {
          const href = (event.target as HTMLElement).closest("a")?.getAttribute("href");
          if (href && !/^(https?:|mailto:|#)/i.test(href)) event.preventDefault();
        }}
      >
        {body}
      </div>
    </div>
  );
}

const MODE_META: Record<Mode, { label: string; icon: ReactNode }> = {
  source: { label: "Source", icon: <Code className="icon-sm" aria-hidden="true" /> },
  preview: { label: "Preview", icon: <Eye className="icon-sm" aria-hidden="true" /> },
  table: { label: "Table", icon: <Table className="icon-sm" aria-hidden="true" /> },
};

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
