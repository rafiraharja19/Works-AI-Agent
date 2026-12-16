import { Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { IconButton } from "@/components/icon-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { UnstyledButton } from "@/components/ui/unstyled";
import type { BrowserHistoryEntry } from "@/lib/api";
import { groupHistoryByDay } from "@/lib/browser/suggest";

/** Panel riwayat (34.7, Ctrl+H). Dialog Works: view native disembunyikan selama terbuka. Judul/URL hanya sebagai teks React. */
export function HistoryPanel({ open, onOpenChange, onVisit }: { open: boolean; onOpenChange: (open: boolean) => void; onVisit: (url: string) => void }) {
  const api = window.works?.desktop?.browser;
  const [query, setQuery] = useState("");
  const [entries, setEntries] = useState<BrowserHistoryEntry[]>([]);
  const [failed, setFailed] = useState(false);
  const load = (q: string) => {
    void api?.history({ action: "list", query: q }).then((list) => (setEntries(list), setFailed(false))).catch(() => setFailed(true));
  };
  useEffect(() => {
    if (open) load(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- muat ulang hanya saat dibuka atau filter berubah
  }, [open, query]);
  const run = (request: Parameters<NonNullable<typeof api>["history"]>[0]) => void api?.history(request).then(() => load(query)).catch(() => setFailed(true));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-modal="true" data-browser-history="" className="max-h-[80vh] overflow-y-auto">
        <DialogTitle>History</DialogTitle>
        <DialogDescription>Pages opened in Works browser tabs. Stored on this computer only, without query strings.</DialogDescription>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={query}
            spellCheck={false}
            aria-label="Search history"
            placeholder="Search history"
            className="h-8 min-w-0 flex-1 rounded-lg border-hairline bg-background px-2 text-body text-foreground outline-none placeholder:text-muted-foreground"
            onChange={(event) => setQuery(event.target.value)}
          />
          <Button variant="destructive" disabled={entries.length === 0} onClick={() => run({ action: "clear" })}>
            Clear all
          </Button>
        </div>
        {failed ? <p role="alert" className="text-footnote text-destructive-text">Could not load history.</p> : null}
        {entries.length === 0 && !failed ? <p className="text-callout text-muted-foreground">No history yet.</p> : null}
        {groupHistoryByDay(entries).map((group) => (
          <section key={group.label} className="space-y-1">
            <h3 className="text-footnote text-muted-foreground">{group.label}</h3>
            <ul>
              {group.entries.map((entry) => (
                <li key={entry.id} data-history-row="" className="flex items-center gap-1">
                  <UnstyledButton
                    className="flex min-h-8 min-w-0 flex-1 flex-col rounded-lg px-2 py-1 text-left hover:bg-surface"
                    onClick={() => {
                      onVisit(entry.url);
                      onOpenChange(false);
                    }}
                  >
                    <span className="truncate text-callout text-foreground">{entry.title || entry.url}</span>
                    <span className="truncate text-caption text-muted-foreground">{entry.url}</span>
                  </UnstyledButton>
                  <IconButton label={`Remove ${entry.title || entry.url} from history`} size={32} variant="plain" onClick={() => run({ action: "remove", id: entry.id })}>
                    <Trash2 className="icon-md" aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
