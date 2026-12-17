import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/provider-logo";
import { BROWSER_NAME, ProfileTitle } from "./bookmark-source-card";
import type { BookmarkProfileErrorReason, BrowserProfile, HistoryProfileResult } from "@/lib/api";

type Preview = Extract<HistoryProfileResult, { status: "preview" }>;

const ERRORS: Record<BookmarkProfileErrorReason, string> = {
  "os-denied": "Windows did not confirm it's you. Nothing was read from your browser.",
  "os-unavailable": "Windows confirmation is not available on this computer. Nothing was read from your browser.",
  locked: "The browser is using its history. Close that browser completely, then try again. Works does not close it for you.",
  "too-large": "The history file of this profile is too large, so it was not imported.",
  unsafe: "This profile could not be read safely, so it was skipped.",
  busy: "Another browser import is already running. Wait for it to finish, then try again.",
  "unknown-profile": "This profile is no longer available.",
  "unavailable-category": "This profile has no history to import.",
  unreadable: "The history of this profile could not be read.",
  empty: "No http or https history was found in this profile.",
  failed: "Could not copy the history from this profile. Nothing was imported.",
};
const RETRY = new Set<BookmarkProfileErrorReason>(["os-denied", "os-unavailable", "locked", "busy", "failed"]);
const entries = (n: number) => `${n.toLocaleString("en-US")} history ${n === 1 ? "entry" : "entries"}`;

type View = { kind: "idle" } | { kind: "profiles"; profiles: BrowserProfile[] } | { kind: "waiting"; profile: BrowserProfile } | { kind: "error"; profile: BrowserProfile; reason: BookmarkProfileErrorReason } | { kind: "preview"; preview: Preview };

/**
 * Riwayat dari profil browser (34.14d, ADR impor-data-browser §0 butir 5). Satu kategori: hanya riwayat. Alur = profil -> konfirmasi Windows (di main) -> pratinjau JUMLAH
 * (tanpa daftar URL) + catatan query/fragment dibuang -> impor setelah konfirmasi. Hasil disimpan di riwayat tab browser; "Delete imported data" hanya menghapus entri hasil impor.
 */
export function HistoryImportSection() {
  const api = window.works?.desktop?.historyImport;
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ["browser-history-import-status"], queryFn: () => (api ? api.status() : Promise.resolve({ imported: false })), staleTime: 0 });
  const [view, setView] = useState<View>({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  if (!api) return null;
  const refresh = () => {
    void status.refetch();
    void queryClient.invalidateQueries({ queryKey: ["browser-history"] });
  };
  const close = () => setView({ kind: "idle" });
  const showProfiles = async () => {
    setMessage(null);
    try {
      setView({ kind: "profiles", profiles: await api.profiles() });
    } catch {
      setMessage({ tone: "error", text: "Could not list the browser profiles." });
    }
  };
  const choose = async (profile: BrowserProfile) => {
    setMessage(null);
    setView({ kind: "waiting", profile });
    try {
      const result = await api.pickProfile({ id: profile.id });
      if (result.status === "cancelled") close();
      else if (result.status === "preview") setView({ kind: "preview", preview: result });
      else setView({ kind: "error", profile, reason: result.reason });
    } catch {
      setView({ kind: "error", profile, reason: "failed" });
    }
  };
  const cancel = () => {
    void api.cancel();
    close();
  };
  const submit = async (preview: Preview) => {
    setBusy(true);
    try {
      const r = await api.commit({ token: preview.token });
      close();
      setMessage({ tone: "ok", text: `Imported ${entries(r.imported)}, skipped ${r.skipped}.` });
      refresh();
    } catch {
      close();
      setMessage({ tone: "error", text: "Could not save the history. Nothing was imported." });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    try {
      await api.remove();
      setMessage({ tone: "ok", text: "Imported history deleted." });
      refresh();
    } catch {
      setMessage({ tone: "error", text: "Could not delete imported history." });
    }
  };
  const CARD = "flex flex-col gap-2 rounded-lg border border-border p-3";
  return (
    <section data-history-import="" className="flex flex-col gap-2">
      <h2 className="px-2 text-micro font-semibold uppercase tracking-[0.05em] text-muted-foreground">History</h2>
      {view.kind === "idle" ? (
        <div className="flex flex-wrap items-center gap-2 px-2">
          <Button size={24} variant="secondary" data-history-import-start="" onClick={() => void showProfiles()}>
            <Download className="icon-sm" aria-hidden="true" />
            Import history from a browser
          </Button>
          {status.data?.imported ? <Button size={24} variant="secondary" data-history-import-delete="" onClick={() => void remove()}>Delete imported data</Button> : null}
        </div>
      ) : null}
      {view.kind === "profiles" ? (
        <div data-history-import-card="profiles" className={CARD}>
          <p className="text-footnote"><span className="font-semibold text-foreground">Choose a browser profile</span> <span className="text-muted-foreground">· browsing history only</span></p>
          <div role="group" aria-label="Browser profiles" className="flex flex-col rounded-md border border-border">
            <p className="px-2 py-1.5 text-micro text-muted-foreground">Profiles on this Windows account</p>
            {view.profiles.length === 0 ? <p data-history-no-profiles="" className="border-t border-border px-2 py-1.5 text-footnote text-muted-foreground">No browser profiles with history were found.</p> : null}
            {view.profiles.map((profile) => (
              <div key={profile.id} data-history-profile={profile.browser} className="flex items-center gap-2 border-t border-border px-2 py-1.5">
                <span className="min-w-0 flex-1"><ProfileTitle profile={profile} /></span>
                <Button size={24} variant="secondary" onClick={() => void choose(profile)}>Choose</Button>
              </div>
            ))}
          </div>
          <p className="text-footnote text-muted-foreground">Works asks Windows to confirm it's you, then reads a temporary copy of the history. Your browser profile is never changed. The copy is deleted right after.</p>
          <div className="flex justify-end"><Button size={24} variant="secondary" onClick={close}>Cancel</Button></div>
        </div>
      ) : null}
      {view.kind === "waiting" ? (
        <div data-history-import-card="waiting" className={CARD}>
          <ProfileTitle profile={view.profile} />
          <p role="status" data-history-waiting="" className="rounded-control bg-status-info-bg px-2.5 py-2 text-footnote text-status-info-text">Waiting for Windows. Confirm it's you in the Windows window. Works reads nothing from your browser until you do.</p>
          <div className="flex justify-end"><Button size={24} variant="secondary" onClick={cancel}>Cancel</Button></div>
        </div>
      ) : null}
      {view.kind === "error" ? (
        <div data-history-import-card="error" className={CARD}>
          <ProfileTitle profile={view.profile} />
          <p role="alert" data-history-error={view.reason} className="rounded-control bg-status-warning-bg px-2.5 py-2 text-footnote text-status-warning-text">{ERRORS[view.reason] ?? ERRORS.failed}</p>
          <div className="flex justify-end gap-2">
            <Button size={24} variant="secondary" onClick={() => void showProfiles()}>Back</Button>
            {RETRY.has(view.reason) ? <Button size={24} variant="secondary" onClick={() => void choose(view.profile)}>Try again</Button> : null}
          </div>
        </div>
      ) : null}
      {view.kind === "preview" ? (
        <div data-history-preview="" data-history-import-card="preview" className={CARD}>
          <p className="flex items-center gap-1.5 text-footnote text-muted-foreground">
            <BrandLogo name={view.preview.browser.toLowerCase()} size="sm" />
            <span className="font-semibold text-foreground">{BROWSER_NAME[view.preview.browser.toLowerCase()] ?? view.preview.browser}</span> <span>· {view.preview.profile} · {entries(view.preview.total)}</span>
          </p>
          <p data-history-note="" className="rounded-control bg-status-warning-bg px-2.5 py-2 text-footnote text-status-warning-text">
            Query strings and fragments are removed from every address (they often hold tokens). Up to {view.preview.limit.toLocaleString("en-US")} of the most recent pages are imported. Page addresses are not shown here.
          </p>
          <p className="text-footnote text-muted-foreground">{view.preview.skipped > 0 ? `${view.preview.skipped} skipped: not http or https. ` : ""}Titles show as plain text. The temporary copy was already deleted.</p>
          <div className="flex justify-end gap-2">
            <Button size={24} variant="secondary" onClick={cancel}>Cancel</Button>
            <Button size={24} variant="primary" disabled={busy} data-history-import-commit="" onClick={() => void submit(view.preview)}>Import {view.preview.total.toLocaleString("en-US")} {view.preview.total === 1 ? "entry" : "entries"}</Button>
          </div>
        </div>
      ) : null}
      {message ? (
        <p role={message.tone === "error" ? "alert" : "status"} data-history-message="" className={message.tone === "error" ? "px-2 text-footnote text-destructive-text" : "rounded-control bg-status-success-bg px-2.5 py-2 text-footnote text-status-success-text"}>
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
