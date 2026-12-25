/** "Previous versions" untuk `.docx` dan `.csv` (34.19). Cadangan dan pemulihannya milik 34.19c; di sini hanya UI. */
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { FileWriteRefusal } from "@/lib/api";
import { formatBytes } from "@/lib/compress";
import { finishEdit, useIsDirty, usePendingClose } from "@/lib/docx-edit";
import { notify } from "@/lib/notify";

type Version = { id: number; size: number; created_at: string };

const PROBLEM: Partial<Record<FileWriteRefusal, string>> = {
  read_only: "This file can only be viewed, so it can’t be restored. It may be signed or contain macros.",
  denied: "Works isn’t allowed to change this file. It may be marked read-only.",
  forbidden: "Works isn’t allowed to change this file.",
  not_found: "That version is no longer available. Works keeps versions for up to 30 days.",
  changed: "This file changed on disk, so nothing was restored. Check it, then try again.",
  locked: "Another app has this file open. Close it there, then try again.",
  backup_failed: "Works couldn’t back up the current file, so nothing was restored.",
  disk_full: "The disk is full. Nothing was restored.",
};
const LOAD_FAILED = "Works couldn’t load the previous versions.";

const when = (value: string) => new Date(value).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "medium" });

export function VersionsDialog({ tabId, path, conversationId, onClose, onRestored }: { tabId: string; path: string; conversationId: string | null; onClose: () => void; onRestored: () => void }) {
  const name = path.split(/[\\/]/).pop()!;
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pick, setPick] = useState<Version | null>(null);
  const [busy, setBusy] = useState(false);
  /** Izin tulis dan hash isi di disk saat daftar dimuat: pemulihan ditolak bila berkas berubah sesudahnya. */
  const grant = useRef<{ id: string; hash: string } | null>(null);
  const dirty = useIsDirty(tabId);
  const asking = usePendingClose() !== null;

  const load = useCallback(async () => {
    grant.current = null;
    setVersions(null);
    const files = window.works!.desktop!.files!;
    const opened = await files.edit(path, conversationId).catch(() => null);
    if (!opened?.ok) {
      setVersions([]);
      // `canceled`: izin tulis ditolak pengguna di dialog Windows.
      return setError(opened?.code === "canceled" ? "Allow Works to change this file to see its previous versions." : (opened && PROBLEM[opened.code]) || LOAD_FAILED);
    }
    const answer = await files.versions(opened.id).catch(() => null);
    grant.current = { id: opened.id, hash: opened.hash };
    setVersions(answer?.ok ? answer.versions : []);
    if (!answer?.ok) setError(LOAD_FAILED);
  }, [path, conversationId]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; // StrictMode: satu dialog izin saja
    started.current = true;
    void load();
  }, [load]);

  const choose = (version: Version) => {
    setError(null);
    if (!dirty) return setPick(version);
    // Sama dengan menutup tab: Save, Don't save, atau Cancel. Simpan mengubah hash, jadi izinnya diambil ulang.
    finishEdit(tabId, () => void load().then(() => grant.current && setPick(version)));
  };

  const restore = async () => {
    const version = pick!;
    setPick(null);
    setBusy(true);
    const files = window.works!.desktop!.files!;
    const answer = await files.restore(grant.current!.id, version.id, grant.current!.hash).catch(() => null);
    setBusy(false);
    if (answer?.ok) {
      notify.action(answer.unchanged ? "The file already matches that version." : "Version restored. The replaced contents are now in Previous versions.");
      onRestored();
      return onClose();
    }
    setError((answer && PROBLEM[answer.code]) || "Works couldn’t restore that version. The file wasn’t changed.");
    await load();
  };

  return (
    <>
      <Dialog open={!pick && !asking} onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Previous versions</DialogTitle>
            <DialogDescription>Works keeps a version of {name} before each save, for up to 30 days.</DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-footnote text-warning">
              {error}
            </p>
          )}
          {!versions ? (
            <p role="status" className="text-footnote text-muted-foreground">
              Loading versions…
            </p>
          ) : versions.length ? (
            <ul className="max-h-80 divide-y divide-border overflow-auto">
              {versions.map((version) => (
                <li key={version.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block text-body">{when(version.created_at)}</span>
                    <span className="block text-footnote text-muted-foreground">{formatBytes(version.size)}</span>
                  </span>
                  <Button variant="secondary" size={28} disabled={busy} aria-label={`Restore version from ${when(version.created_at)}`} onClick={() => choose(version)}>
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            !error && <p className="text-footnote text-muted-foreground">No previous versions yet</p>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={pick !== null} onOpenChange={(open) => !open && setPick(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore this version of {name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The file goes back to {pick && when(pick.created_at)}. Its current contents are saved as a version first, so you can restore them again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void restore()}>Restore</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
