import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ProfileTitle } from "./bookmark-source-card";
import type { BookmarkProfileErrorReason, BrowserProfile, CookieProfileResult } from "@/lib/api";

export type CookieProfilePreview = Extract<CookieProfileResult, { status: "preview" }>;

const ERRORS: Record<BookmarkProfileErrorReason, string> = {
  "os-denied": "Windows did not confirm it's you. Nothing was read from your browser.",
  "os-unavailable": "Windows confirmation is not available on this computer. Nothing was read from your browser.",
  locked: "Firefox is using its cookies. Close Firefox completely, then try again. Works does not close it for you.",
  "too-large": "The cookie database of this profile is too large, so it was not read.",
  unsafe: "This profile could not be read safely, so it was skipped.",
  busy: "Another browser import is already running. Wait for it to finish, then try again.",
  "unknown-profile": "This profile is no longer available.",
  "unavailable-category": "This profile has no cookies to import.",
  unreadable: "The cookies of this profile could not be read.",
  empty: "No usable cookies were found in this profile. Expired, local, and invalid cookies are skipped.",
  failed: "Could not copy the cookies from this profile. Nothing was imported.",
};
const RETRY = new Set<BookmarkProfileErrorReason>(["os-denied", "os-unavailable", "locked", "busy", "failed"]);

type View = { kind: "source" } | { kind: "profiles"; profiles: BrowserProfile[] } | { kind: "waiting"; profile: BrowserProfile } | { kind: "error"; profile: BrowserProfile; reason: BookmarkProfileErrorReason };

const ROW = "flex items-center gap-2 rounded-md border border-border px-2 py-1.5";

/**
 * Pilih sumber impor cookie (34.14e, ADR §0 butir 3): berkas atau profil FIREFOX. Chrome/Edge tidak ditawarkan (cookie `v20` app-bound).
 * Profil datang dari main tanpa path; `pickProfile` memicu konfirmasi Windows di main sebelum ada yang dibaca. Pratinjau = pratinjau berkas 34.14.
 */
export function CookieSourceCard({ onFile, onPreview, onClose }: { onFile: () => void; onPreview: (preview: CookieProfilePreview) => void; onClose: () => void }) {
  const api = window.works?.desktop?.cookies;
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
    <div data-cookie-source="" className="flex flex-col gap-2 rounded-lg border border-border p-3">
      {view.kind === "source" ? (
        <>
          <p className="text-footnote font-semibold text-foreground">Where are the cookies?</p>
          <div className={ROW}>
            <span className="flex-1 text-footnote"><span className="font-semibold text-foreground">From a file</span> <span className="text-muted-foreground">· cookies.txt or a JSON export</span></span>
            <Button size={24} variant="secondary" data-cookie-source-file="" onClick={onFile}>Choose file</Button>
          </div>
          <div className={ROW}>
            <span className="flex-1 text-footnote"><span className="font-semibold text-foreground">From Firefox</span> <span className="text-muted-foreground">· a Firefox profile on this computer</span></span>
            <Button size={24} variant="secondary" data-cookie-source-firefox="" onClick={() => void showProfiles()}>Choose profile</Button>
          </div>
          <p data-cookie-source-note="" className="text-footnote text-muted-foreground">Chrome and Edge are not offered: they lock their cookies to the browser, so Works cannot read them. Export a cookies file from them instead.</p>
          {failed ? <p role="alert" className="text-footnote text-destructive-text">Could not list the Firefox profiles.</p> : null}
          <div className="flex justify-end"><Button size={24} variant="secondary" onClick={onClose}>Cancel</Button></div>
        </>
      ) : null}
      {view.kind === "profiles" ? (
        <>
          <p className="text-footnote"><span className="font-semibold text-foreground">Choose a Firefox profile</span> <span className="text-muted-foreground">· cookies only</span></p>
          <div role="group" aria-label="Firefox profiles" className="flex flex-col rounded-md border border-border">
            <p className="px-2 py-1.5 text-micro text-muted-foreground">Firefox profiles on this Windows account</p>
            {view.profiles.length === 0 ? <p data-cookie-no-profiles="" className="border-t border-border px-2 py-1.5 text-footnote text-muted-foreground">No Firefox profiles with cookies were found.</p> : null}
            {view.profiles.map((profile) => (
              <div key={profile.id} data-cookie-profile={profile.browser} className="flex items-center gap-2 border-t border-border px-2 py-1.5">
                <span className="min-w-0 flex-1"><ProfileTitle profile={profile} /></span>
                <Button size={24} variant="secondary" onClick={() => void choose(profile)}>Choose</Button>
              </div>
            ))}
          </div>
          <p className="text-footnote text-muted-foreground">Works asks Windows to confirm it's you, then reads a temporary copy of the cookies. Your Firefox profile is never changed. The copy is deleted right after. You pick the sites next; none are selected.</p>
          <div className="flex justify-end gap-2">
            <Button size={24} variant="secondary" onClick={() => setView({ kind: "source" })}>Back</Button>
            <Button size={24} variant="secondary" onClick={onClose}>Cancel</Button>
          </div>
        </>
      ) : null}
      {view.kind === "waiting" ? (
        <>
          <ProfileTitle profile={view.profile} />
          <p role="status" data-cookie-waiting="" className="rounded-control bg-status-info-bg px-2.5 py-2 text-footnote text-status-info-text">Waiting for Windows. Confirm it's you in the Windows window. Works reads nothing from your browser until you do.</p>
          <div className="flex justify-end"><Button size={24} variant="secondary" onClick={cancelWaiting}>Cancel</Button></div>
        </>
      ) : null}
      {view.kind === "error" ? (
        <>
          <ProfileTitle profile={view.profile} />
          <p role="alert" data-cookie-profile-error={view.reason} className="rounded-control bg-status-warning-bg px-2.5 py-2 text-footnote text-status-warning-text">{ERRORS[view.reason] ?? ERRORS.failed}</p>
          <div className="flex justify-end gap-2">
            <Button size={24} variant="secondary" onClick={() => void showProfiles()}>Back</Button>
            {RETRY.has(view.reason) ? <Button size={24} variant="primary" onClick={() => void choose(view.profile)}>Try again</Button> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
