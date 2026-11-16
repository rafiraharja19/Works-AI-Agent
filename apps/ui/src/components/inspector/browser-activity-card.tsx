import { EyeOff, Globe } from "lucide-react";
import { InspectorCard } from "@/components/inspector/session-rail";
import { formatActionTime, useBrowserActivity } from "@/lib/browser-activity";

/** Kartu rail "Browser activity" (14b 10.4, mockup subagen `.bt`/`.btn`/`.be`): waktu, origin, aksi; keadaan kosong. Tersembunyi bila browser mati dan belum ada jejak. */
export function BrowserActivityCard({ conversationId, pending }: { conversationId: string | null; pending: boolean }) {
  const data = useBrowserActivity(conversationId, pending).data;
  if (!data || (!data.enabled && data.actions.length === 0)) return null;
  const rows = data.actions;
  return (
    <InspectorCard title="Browser activity" icon={Globe} summary={`${rows.length} actions`}>
      {rows.length === 0 ? (
        <div data-browser-empty="" className="flex flex-col items-center gap-1 px-2 pb-2 pt-3.5 text-center text-footnote">
          <Globe className="size-5 text-muted-foreground" aria-hidden="true" />
          <b className="text-callout text-foreground" style={{ fontWeight: 500 }}>No browser actions yet</b>
          <span>Pages Works opens and clicks it makes in the browser will be listed here.</span>
        </div>
      ) : (
        <>
          <div role="table" data-browser-trail="" className="grid grid-cols-[58px_minmax(0,1.6fr)_minmax(0,1fr)] text-caption">
            <div role="row" className="contents uppercase tracking-wide">
              <div role="columnheader" className="py-1">Time</div>
              <div role="columnheader" className="py-1">Origin</div>
              <div role="columnheader" className="py-1">Action</div>
            </div>
            {rows.map((row, index) => (
              <div key={`${row.time}-${index}`} role="row" className="contents">
                <div role="cell" className="truncate border-t border-border py-1 font-mono tabular-nums">{formatActionTime(row.time)}</div>
                <div role="cell" className="truncate border-t border-border py-1 pr-2 font-mono" title={row.origin}>{row.origin}</div>
                <div role="cell" className="truncate border-t border-border py-1" title={row.action}>{row.action}</div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-caption">
            <EyeOff className="icon-sm shrink-0" aria-hidden="true" />
            Form values are never recorded.
          </div>
        </>
      )}
    </InspectorCard>
  );
}
