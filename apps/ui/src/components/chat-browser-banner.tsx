import { Square } from "lucide-react";
import { UnstyledButton } from "@/components/ui/unstyled";
import { browserActivityApi, useBrowserActivity, useInvalidateBrowserActivity } from "@/lib/browser-activity";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";

/**
 * Banner di atas composer selama sesi browser agen aktif (14b 10.4, mockup subagen `.bnr`). Stop: server menutup browser dan melepas kendali,
 * lalu giliran yang berjalan dihentikan lewat `onStopped`.
 */
export function ChatBrowserBanner({ conversationId, pending, onStopped }: { conversationId: string | null; pending: boolean; onStopped: () => void }) {
  const { t } = useI18n();
  const invalidate = useInvalidateBrowserActivity();
  const session = useBrowserActivity(conversationId, pending).data?.session;
  if (!session?.active) return null;
  const detail = session.origin && session.tabs ? t("browser.banner.origin", { origin: session.origin, tabs: session.tabs }) : session.origin || (session.tabs ? t("browser.banner.tabs", { tabs: session.tabs }) : "");
  const stop = async () => {
    try {
      await browserActivityApi.stop();
      onStopped();
    } catch (error) {
      notify.error(t("browser.banner.stopFailed"), { cause: error });
    } finally {
      void invalidate();
    }
  };
  return (
    <div role="status" data-browser-banner="" className="mx-auto mb-1.5 flex min-h-11 w-full max-w-(--chat-column-width) items-center gap-2.5 rounded-xl border border-accent bg-accent/10 py-1.5 pl-3 pr-2 text-footnote">
      <span aria-hidden="true" className="size-[7px] shrink-0 rounded-full bg-accent" />
      <span className="flex min-w-0 flex-1 flex-col leading-snug">
        <span className="text-foreground" style={{ fontWeight: 500 }}>{t("browser.banner.title")}</span>
        {detail ? <span className="truncate text-caption text-muted-foreground">{detail}</span> : null}
      </span>
      <UnstyledButton
        type="button"
        onClick={() => void stop()}
        className="inline-flex min-h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-status-danger bg-surface-2 px-2.5 text-footnote text-status-danger-text hover:bg-status-danger-bg"
      >
        <Square className="icon-sm fill-current" aria-hidden="true" />
        {t("browser.banner.stop")}
      </UnstyledButton>
    </div>
  );
}
