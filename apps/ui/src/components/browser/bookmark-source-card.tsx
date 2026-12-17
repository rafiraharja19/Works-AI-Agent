import { useState } from "react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/provider-logo";
import type { BookmarkProfileErrorReason, BookmarkProfileResult, BrowserProfile } from "@/lib/api";

export type ProfilePreview = Extract<BookmarkProfileResult, { status: "preview" }>;

export const BROWSER_NAME: Record<string, string> = { chrome: "Chrome", edge: "Edge", firefox: "Firefox" };

const ERRORS: Record<BookmarkProfileErrorReason, string> = {
  "os-denied": "Windows did not confirm it's you. Nothing was read from your browser.",
  "os-unavailable": "Windows confirmation is not available on this computer. Nothing was read from your browser.",
  locked: "The browser is using its bookmarks. Close that browser completely, then try again. Works does not close it for you.",
  "too-large": "The bookmarks file of this profile is too large, so it was not imported.",
  unsafe: "This profile could not be read safely, so it was skipped.",
  busy: "Another browser import is already running. Wait for it to finish, then try again.",
  "unknown-profile": "This profile is no longer available.",
  "unavailable-category": "This profile has no bookmarks to import.",
  unreadable: "The bookmarks of this profile could not be read.",
  empty: "No http or https bookmarks were found in this profile.",
  failed: "Could not copy the bookmarks from this profile. Nothing was imported.",
};

type View = { kind: "source" } | { kind: "profiles"; profiles: BrowserProfile[] } | { kind: "waiting"; profile: BrowserProfile } | { kind: "error"; profile: BrowserProfile; reason: BookmarkProfileErrorReason };

export function ProfileTitle({ profile }: { profile: BrowserProfile }) {
  return (
    <span className="flex min-w-0 items-center gap-2 text-footnote">
      <BrandLogo name={profile.browser} size="sm" />
      <span className="truncate">
        <span className="font-semibold text-foreground">{BROWSER_NAME[profile.browser] ?? profile.browser}</span> <span className="text-muted-foreground">· {profile.name}</span>
      </span>
    </span>
  );
}

const ROW = "flex items-center gap-2 rounded-md border border-border px-2 py-1.5";

/**
 * Pilih sumber impor bookmark (34.14c, ADR §7.1): berkas atau profil browser. Profil datang dari main tanpa path;
 * `pickProfile` memicu konfirmasi Windows di main sebelum ada yang dibaca. Pratinjau yang dihasilkan sama dengan 34.10.
 */
export function BookmarkSourceCard({ onFile, onPreview, onClose }: { onFile: () => void; onPreview: (preview: ProfilePreview) => void; onClose: () => void }) {
  const api = window.works?.desktop?.bookmarks;
  const [view, setView] = useState<View>({ kind: "source" });
  const [failed, setFailed] = useState(false);
  if (!api) return null;

  const showProfiles = async () => {
    setFailed(false);
    try {
      setView({ kind: "profiles", profiles: (await api.profiles?.()) ?? [] });
    } catch {
      setFailed(true);
    }
  };
  const choose = async (profile: BrowserProfile) => {
    setView({ kind: "waiting", profile });
    try {
      const result = await api.pickProfile?.({ id: profile.id });
      if (!result || result.status === "cancelled") onClose();
      else if (result.status === "preview") onPreview(result);
      else setView({ kind: "error", profile, reason: result.reason });
    } catch {
      setView({ kind: "error", profile, reason: "failed" });
    }
  };
  const cancelWaiting = () => {
    void api.cancel();
    onClose();
  };

  return (
    <div data-bookmark-source="" className="flex flex-col gap-2 rounded-lg border border-border p-3">
      {view.kind === "source" ? (
        <>
          <p className="text-footnote font-semibold text-foreground">Where are the bookmarks?</p>
          <div className={ROW}>
            <span className="flex-1 text-footnote"><span className="font-semibold text-foreground">From a file</span> <span className="text-muted-foreground">· HTML file exported from a browser</span></span>
            <Button size={24} variant="secondary" data-bookmark-source-file="" onClick={onFile}>Choose file</Button>
          </div>
          <div className={ROW}>
            <span className="flex-1 text-footnote"><span className="font-semibold text-foreground">From a browser</span> <span className="text-muted-foreground">· Chrome, Edge, or Firefox on this computer</span></span>
            <Button size={24} variant="secondary" data-bookmark-source-browser="" onClick={() => void showProfiles()}>Choose browser</Button>
          </div>
          {failed ? <p role="alert" className="text-footnote text-destructive-text">Could not list the browser profiles.</p> : null}
          <div className="flex justify-end"><Button size={24} variant="secondary" onClick={onClose}>Cancel</Button></div>
        </>
      ) : null}
      {view.kind === "profiles" ? (
        <>
          <p className="text-footnote"><span className="font-semibold text-foreground">Choose a browser profile</span> <span className="text-muted-foreground">· bookmarks only</span></p>
          <div role="group" aria-label="Browser profiles" className="flex flex-col rounded-md border border-border">
            <p className="px-2 py-1.5 text-micro text-muted-foreground">Profiles on this Windows account</p>
            {view.profiles.length === 0 ? <p data-bookmark-no-profiles="" className="border-t border-border px-2 py-1.5 text-footnote text-muted-foreground">No browser profiles with bookmarks were found.</p> : null}
            {view.profiles.map((profile) => (
              <div key={profile.id} data-bookmark-profile={profile.browser} className="flex items-center gap-2 border-t border-border px-2 py-1.5">
                <span className="min-w-0 flex-1"><ProfileTitle profile={profile} /></span>
                <Button size={24} variant="secondary" onClick={() => void choose(profile)}>Choose</Button>
              </div>
            ))}
          </div>
          <p className="text-footnote text-muted-foreground">Works asks Windows to confirm it's you, then reads a temporary copy of the bookmarks. Your browser profile is never changed. The copy is deleted right after.</p>
          <div className="flex justify-end gap-2">
            <Button size={24} variant="secondary" onClick={() => setView({ kind: "source" })}>Back</Button>
            <Button size={24} variant="secondary" onClick={onClose}>Cancel</Button>
          </div>
        </>
      ) : null}
      {view.kind === "waiting" ? (
        <>
          <ProfileTitle profile={view.profile} />
          <p role="status" data-bookmark-waiting="" className="rounded-control bg-status-info-bg px-2.5 py-2 text-footnote text-status-info-text">Waiting for Windows. Confirm it's you in the Windows window. Works reads nothing from your browser until you do.</p>
          <div className="flex justify-end"><Button size={24} variant="secondary" onClick={cancelWaiting}>Cancel</Button></div>
        </>
      ) : null}
      {view.kind === "error" ? (
        <>
          <ProfileTitle profile={view.profile} />
          <p role="alert" data-bookmark-profile-error={view.reason} className="rounded-control bg-status-warning-bg px-2.5 py-2 text-footnote text-status-warning-text">{ERRORS[view.reason] ?? ERRORS.failed}</p>
          <div className="flex justify-end gap-2">
            <Button size={24} variant="secondary" onClick={() => void showProfiles()}>Back</Button>
            {view.reason === "os-denied" || view.reason === "os-unavailable" || view.reason === "locked" || view.reason === "busy" || view.reason === "failed" ? (
              <Button size={24} variant="primary" onClick={() => void choose(view.profile)}>Try again</Button>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
