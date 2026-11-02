import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describeError } from "@/components/kit";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useI18n } from "@/lib/i18n";
import { autoWarningSeen, markAutoWarningSeen, workModeApi, type WorkMode } from "@/lib/work-mode";

/**
 * Pemilih mode pengerjaan (Fase 18.6) di atas composer: Manual / Plan / Auto per percakapan. Lencana mode selalu terlihat, juga saat Auto diwarisi.
 * Percakapan baru (belum ada id) mengatur mode untuk percakapan berikutnya (mode terakhir). Saat giliran berjalan, mode di-poll agar perubahan oleh kartu Rencana
 * (Run in Manual / Run in Auto) langsung tampil.
 */
export function ChatModeBar({ conversationId, streaming }: { conversationId: string | null; streaming: boolean }) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const key = ["work-mode", conversationId ?? "new"] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<WorkMode> => (conversationId ? (await workModeApi.get(conversationId)).mode : (await workModeApi.lastMode()).last_mode),
    refetchInterval: streaming ? 2000 : false,
    retry: false,
  });
  const [confirmAuto, setConfirmAuto] = useState(false);
  const mode = query.data ?? "manual";

  useEffect(() => {
    if (!streaming) void queryClient.invalidateQueries({ queryKey: key });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat giliran selesai
  }, [streaming]);

  const apply = async (next: WorkMode) => {
    try {
      if (conversationId) await workModeApi.set(conversationId, next);
      else await workModeApi.setLastMode(next);
      queryClient.setQueryData(key, next);
      toast.success(t("bot.modeSet", { mode: t(`bot.mode_${next}`) }));
    } catch (error) {
      toast.error(describeError(error) || t("bot.modeFailed"));
    }
  };
  const choose = (next: WorkMode) => {
    if (next === mode) return;
    if (next === "auto" && !autoWarningSeen()) setConfirmAuto(true);
    else void apply(next);
  };

  if (query.isError) return null;
  return (
    <section aria-label={t("bot.modeTitle")} className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 px-4 pb-2">
      <SegmentedControl
        label={t("bot.modeTitle")}
        value={mode}
        onChange={choose}
        options={[
          { value: "manual", label: t("bot.mode_manual") },
          { value: "plan", label: t("bot.mode_plan") },
          { value: "auto", label: t("bot.mode_auto") },
        ]}
      />
      <p className="min-w-0 flex-1 text-footnote text-muted-foreground" data-testid="work-mode-hint">
        {t(`bot.modeHint_${mode}`)}
      </p>
      <ConfirmDialog
        open={confirmAuto}
        onOpenChange={setConfirmAuto}
        title={t("bot.modeAutoTitle")}
        description={t("bot.modeAutoText")}
        confirmLabel={t("bot.modeAutoConfirm")}
        cancelLabel={t("bot.modeCancel")}
        onConfirm={async () => {
          markAutoWarningSeen();
          await apply("auto");
        }}
      />
    </section>
  );
}
