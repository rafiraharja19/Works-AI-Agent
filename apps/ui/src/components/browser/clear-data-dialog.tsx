import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import type { BrowserClearRequest } from "@/lib/api";

/** Clear browsing data (34.7, moved from the new tab page in 34.7c to the ⋯ menu). Uses the existing `clearData` IPC; no new channel. */
export function ClearDataDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const api = window.works?.desktop?.browser;
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<Required<BrowserClearRequest>>({ history: true, cookies: false, cache: false, bookmarks: false });
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const none = !choice.history && !choice.cookies && !choice.cache && !choice.bookmarks;
  const change = (next: Required<BrowserClearRequest>) => (setChoice(next), setDone(null), setFailed(false));
  const clear = async () => {
    if (!api) return;
    setBusy(true);
    setDone(null);
    setFailed(false);
    try {
      const result = await api.clearData(choice);
      const parts = [result.history && "history", result.cookies && "cookies and site data", result.cache && "cache", result.bookmarks && "imported bookmarks"].filter(Boolean);
      setDone(`Cleared ${parts.join(", ")}.`);
      void queryClient.invalidateQueries({ queryKey: ["browser-history"] });
      void queryClient.invalidateQueries({ queryKey: ["browser-bookmarks"] });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-modal="true" data-browser-clear-data="" size="sm">
        <DialogTitle>Clear browsing data?</DialogTitle>
        <DialogDescription>Browser tabs run separately from your Works data. Only the Works browser is affected.</DialogDescription>
        <div className="flex flex-col gap-1">
          <Checkbox checked={choice.history} onChange={(v) => change({ ...choice, history: v })} label="Browsing history" />
          <Checkbox checked={choice.cookies} onChange={(v) => change({ ...choice, cookies: v })} label="Cookies and site data" />
          <Checkbox checked={choice.cache} onChange={(v) => change({ ...choice, cache: v })} label="Cached files" />
          <Checkbox checked={choice.bookmarks} onChange={(v) => change({ ...choice, bookmarks: v })} label="Imported bookmarks" />
        </div>
        {done ? (
          <span role="status" data-clear-done="" className="flex items-center gap-1 text-footnote text-status-success-text">
            <Check className="icon-sm" aria-hidden="true" />
            {done}
          </span>
        ) : null}
        {failed ? <p role="alert" className="text-footnote text-destructive-text">Could not clear browsing data.</p> : null}
        <DialogFooter>
          <Button variant="secondary" autoFocus onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="destructive" disabled={busy || none} onClick={() => void clear()}>Clear</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
