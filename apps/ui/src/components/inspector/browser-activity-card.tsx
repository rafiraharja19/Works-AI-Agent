import { EyeOff, Globe } from "lucide-react";
import { InspectorCard } from "@/components/inspector/session-rail";
import { formatActionTime, useBrowserActivity } from "@/lib/browser-activity";
import { useI18n } from "@/lib/i18n";

/** Kartu rail "Browser activity" (14b 10.4, mockup subagen `.bt`/`.btn`/`.be`): waktu, origin, aksi; keadaan kosong. Tersembunyi bila browser mati dan belum ada jejak. */
export function BrowserActivityCard({ conversationId, pending }: { conversationId: string | null; pending: boolean }) {
  const { t } = useI18n();
  const data = useBrowserActivity(conversationId, pending).data;
  if (!data || (!data.enabled && data.actions.length === 0)) return null;
  const rows = data.actions;
  return (
    <InspectorCard title={t("browser.activity.title")} icon={Globe} summary={t("browser.activity.count", { n: rows.length })}>
      {rows.length === 0 ? (
        <div data-browser-empty="" className="flex flex-col items-center gap-1 px-2 pb-2 pt-3.5 text-center text-footnote">
          <Globe className="size-5 text-muted-foreground" aria-hidden="true" />
          <b className="text-callout text-foreground" style={{ fontWeight: 500 }}>{t("browser.activity.emptyTitle")}</b>
          <span>{t("browser.activity.emptyBody")}</span>
        </div>
      ) : (
        <>
          <div role="table" data-browser-trail="" className="grid grid-cols-[58px_minmax(0,1.6fr)_minmax(0,1fr)] text-caption">
            <div role="row" className="contents uppercase tracking-wide">
              <div role="columnheader" className="py-1">{t("browser.activity.time")}</div>
              <div role="columnheader" className="py-1">{t("browser.activity.origin")}</div>
              <div role="columnheader" className="py-1">{t("browser.activity.action")}</div>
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
            {t("browser.activity.private")}
          </div>
        </>
      )}
    </InspectorCard>
  );
}
