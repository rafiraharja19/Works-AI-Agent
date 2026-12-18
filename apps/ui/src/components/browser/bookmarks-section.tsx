import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Globe } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { UnstyledButton } from "@/components/ui/unstyled";
import { BrandLogo } from "@/components/provider-logo";
import { SiteFavicon } from "./site-favicon";
import { BookmarkSourceCard, BROWSER_NAME } from "./bookmark-source-card";
import { ImportRow } from "./import-row";
import type { BookmarkData, BookmarkPickResult, BookmarkPreviewFolder } from "@/lib/api";

type Preview = Extract<BookmarkPickResult, { status: "preview" }>;
const REJECTED: Record<string, string> = {
  "too-large": "This file is larger than 5 MB, so it was not read.",
  empty: "No http or https bookmarks were found in this file.",
  unreadable: "Could not read this file.",
};
const FOLDER_LABEL = (name: string) => name || "No folder";
const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
};
const depthOf = (folder: { parent: string | null }, byId: Map<string, { parent: string | null }>) => {
  let depth = 0;
  for (let cur = folder.parent ? byId.get(folder.parent) : undefined; cur && depth < 20; cur = cur.parent ? byId.get(cur.parent) : undefined) depth += 1;
  return depth;
};

/** Pratinjau impor (34.10, V-9..V-11): inline di halaman tab baru. Nama folder dan jumlah saja; semua teks dirender sebagai teks polos. */
function PreviewCard({ preview, onCancel, onDone, onFailed }: { preview: Preview; onCancel: () => void; onDone: (r: { imported: number; skipped: number }) => void; onFailed: () => void }) {
  const api = window.works?.desktop?.bookmarks;
  const [chosen, setChosen] = useState(() => new Set(preview.folders.map((f) => f.id)));
  const [busy, setBusy] = useState(false);
  const byId = new Map(preview.folders.map((f) => [f.id, f]));
  const descendants = (id: string): string[] => [id, ...preview.folders.filter((f) => f.parent === id).flatMap((f) => descendants(f.id))];
  const toggle = (folder: BookmarkPreviewFolder, on: boolean) =>
    setChosen((prev) => {
      const next = new Set(prev);
      for (const id of descendants(folder.id)) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const count = preview.folders.filter((f) => chosen.has(f.id)).reduce((sum, f) => sum + f.count, 0);
  const submit = async () => {
    if (!api) return;
    setBusy(true);
    try {
      onDone(await api.commit({ token: preview.token, folders: [...chosen] }));
    } catch {
      onFailed();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div data-bookmark-preview="" className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <p className="flex items-center gap-1.5 text-footnote text-muted-foreground">
        {preview.browser ? <BrandLogo name={preview.browser} size="sm" /> : null}
        <span className="font-semibold text-foreground">{preview.browser ? `${BROWSER_NAME[preview.browser] ?? preview.browser} · ${preview.profile ?? ""}` : preview.fileName}</span> <span>· {Math.max(1, Math.round(preview.size / 1024))} KB · {preview.total} {preview.total === 1 ? "bookmark" : "bookmarks"} in {preview.folders.length} {preview.folders.length === 1 ? "folder" : "folders"}</span>
      </p>
      <div className="flex flex-col rounded-md border border-border p-1" role="group" aria-label="Folders to import">
        {preview.folders.map((folder) => (
          <div key={folder.id} data-bookmark-folder={folder.id} className="flex items-center gap-2 px-2 py-1" style={{ paddingLeft: 8 + depthOf(folder, byId) * 18 }}>
            <Checkbox compact checked={chosen.has(folder.id)} onChange={(on) => toggle(folder, on)} label={<span className="truncate text-footnote">{FOLDER_LABEL(folder.name)}</span>} />
            <span className="ml-auto shrink-0 text-footnote text-muted-foreground">{folder.count}</span>
          </div>
        ))}
      </div>
      {preview.skipped > 0 ? <p className="text-footnote text-muted-foreground">{preview.skipped} skipped: not http or https.</p> : null}
      {preview.truncated ? <p className="text-footnote text-muted-foreground">Only the first 5,000 entries are read.</p> : null}
      <p className="text-footnote text-muted-foreground">{preview.browser ? "Web content is untrusted: titles show as plain text. The temporary copy was already deleted." : "Bookmark titles come from the file and are shown as plain text."}</p>
      <div className="flex justify-end gap-2">
        <Button size={24} variant="secondary" onClick={onCancel}>Cancel</Button>
        <Button size={24} variant="primary" disabled={busy || count === 0} onClick={() => void submit()}>Import {count} {count === 1 ? "bookmark" : "bookmarks"}</Button>
      </div>
    </div>
  );
}

function BookmarkList({ data, onOpen }: { data: BookmarkData; onOpen: (url: string) => void }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(data.folders.length ? [data.items[0]?.folder ?? ""] : []));
  const byFolder = new Map<string, BookmarkData["items"]>();
  for (const item of data.items) byFolder.set(item.folder, [...(byFolder.get(item.folder) ?? []), item]);
  const byId = new Map(data.folders.map((f) => [f.id, f]));
  const shown = data.folders.filter((f) => byFolder.has(f.id));
  return (
    <div data-bookmark-list="" className="flex flex-col rounded-lg border border-border dark:border-foreground/20">
      {shown.map((folder, index) => {
        const expanded = open.has(folder.id);
        const Chevron = expanded ? ChevronDown : ChevronRight;
        return (
          <div key={folder.id} className={index === 0 ? "" : "border-t border-border dark:border-foreground/20"}>
            <UnstyledButton
              aria-expanded={expanded}
              data-bookmark-folder-toggle={folder.id}
              className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-footnote text-foreground hover:bg-surface"
              style={{ paddingLeft: 8 + depthOf(folder, byId) * 12 }}
              onClick={() => setOpen((prev) => (prev.has(folder.id) ? new Set([...prev].filter((id) => id !== folder.id)) : new Set(prev).add(folder.id)))}
            >
              <Chevron className="icon-sm text-foreground" aria-hidden="true" />
              <span className="truncate">{FOLDER_LABEL(folder.name)}</span>
              <span>{byFolder.get(folder.id)?.length}</span>
            </UnstyledButton>
            {expanded
              ? (byFolder.get(folder.id) ?? []).map((item, i) => (
                  <UnstyledButton key={`${item.url}-${i}`} data-bookmark-item="" title={item.url} className="flex w-full items-baseline gap-1.5 border-t border-border dark:border-foreground/20 py-1.5 pr-3 text-left text-callout hover:bg-surface" style={{ paddingLeft: 12 + depthOf(folder, byId) * 12 }} onClick={() => onOpen(item.url)}>
                    <SiteFavicon url={item.url} className="size-4 shrink-0 self-center rounded-sm" fallback={<Globe className="icon-sm shrink-0 self-center text-muted-foreground" aria-hidden="true" />} />
                    <span className="truncate">{item.title}</span>
                    <span className="shrink-0 text-footnote text-muted-foreground">{host(item.url)}</span>
                  </UnstyledButton>
                ))
              : null}
          </div>
        );
      })}
    </div>
  );
}

/** Daftar bookmark di halaman tab baru (hasil saja). Impor ada di dialog menu ⋯ (BookmarksImport). */
export function BookmarksSection({ onOpen }: { onOpen: (url: string) => void }) {
  const api = window.works?.desktop?.bookmarks;
  const list = useQuery({ queryKey: ["browser-bookmarks"], queryFn: () => (api ? api.list() : Promise.resolve({ folders: [], items: [] } as BookmarkData)), staleTime: 0 });
  const data = list.data;
  if (!api || !data || data.items.length === 0) return null;
  return (
    <section data-bookmarks="" className="flex flex-col gap-2">
      <h2 className="px-2 text-micro font-semibold uppercase tracking-[0.05em] text-muted-foreground">Bookmarks</h2>
      <BookmarkList data={data} onOpen={onOpen} />
    </section>
  );
}

/** Impor bookmark (34.10, dipindah ke dialog menu ⋯). Tidak tampil bila bridge desktop tidak ada. */
export function BookmarksImport() {
  const api = window.works?.desktop?.bookmarks;
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["browser-bookmarks"], queryFn: () => (api ? api.list() : Promise.resolve({ folders: [], items: [] } as BookmarkData)), staleTime: 0 });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  if (!api) return null;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["browser-bookmarks"] });
  const start = () => {
    setMessage(null);
    if (api.profiles && api.pickProfile) setChoosing(true);
    else void pick();
  };
  const pick = async () => {
    setChoosing(false);
    setMessage(null);
    try {
      const result = await api.pick();
      if (result.status === "preview") setPreview(result);
      else if (result.status === "rejected") setMessage({ tone: "error", text: REJECTED[result.reason] ?? REJECTED.unreadable });
    } catch {
      setMessage({ tone: "error", text: REJECTED.unreadable });
    }
  };
  const cancel = () => {
    setPreview(null);
    void api.cancel();
  };
  const remove = async () => {
    try {
      await api.remove();
      setMessage({ tone: "ok", text: "Imported bookmarks deleted." });
      refresh();
    } catch {
      setMessage({ tone: "error", text: "Could not delete imported bookmarks." });
    }
  };
  const count = list.data?.items.length ?? 0;
  return (
    <section data-bookmarks-import="" className="flex flex-col gap-2">
      {choosing ? (
        <BookmarkSourceCard onFile={() => void pick()} onPreview={(r) => (setChoosing(false), setPreview(r))} onClose={() => setChoosing(false)} />
      ) : preview ? (
        <PreviewCard
          preview={preview}
          onCancel={cancel}
          onDone={(r) => (setPreview(null), setMessage({ tone: "ok", text: `Imported ${r.imported} ${r.imported === 1 ? "bookmark" : "bookmarks"}, skipped ${r.skipped}.` }), refresh())}
          onFailed={() => (setPreview(null), setMessage({ tone: "error", text: "Could not save the bookmarks. Nothing was imported." }))}
        />
      ) : (
        <ImportRow title="Bookmarks" detail={`From an HTML file or a browser profile${count > 0 ? ` · ${count} imported` : ""}`} onImport={start} onDelete={count > 0 ? () => void remove() : undefined} attr="bookmark" />
      )}
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} data-bookmark-message="" className={message.tone === "error" ? "px-2 text-footnote text-destructive-text" : "px-2 text-footnote text-status-success-text"}>
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
