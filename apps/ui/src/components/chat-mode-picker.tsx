import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describeError } from "@/components/kit";
import { ChevronDown, Hand, ListOrdered, Zap } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { autoWarningSeen, markAutoWarningSeen, workModeApi, type WorkMode } from "@/lib/work-mode";

/**
 * Pemilih mode pengerjaan (Fase 18.6; dipindah ke baris kontrol composer di 14b.10a-R): Manual / Plan / Auto per percakapan. Label mode selalu terlihat di tombol, juga saat Auto diwarisi.
 * Percakapan baru (belum ada id) mengatur mode untuk percakapan berikutnya (mode terakhir). Saat giliran berjalan, mode di-poll agar perubahan oleh kartu Rencana
 * (Run in Manual / Run in Auto) langsung tampil.
 */
export function ChatModePicker({ conversationId, streaming }: { conversationId: string | null; streaming: boolean }) {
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
    } catch (error) {
      notify.error(describeError(error) || "Could not change the mode.");
    }
  };
  const choose = async (next: WorkMode) => {
    if (next === mode) return;
    if (next === "auto" && !(await autoWarningSeen())) setConfirmAuto(true);
    else void apply(next);
  };

  if (query.isError) return null;
  const modes: WorkMode[] = ["manual", "plan", "auto"];
  const ModeIcon = mode === "plan" ? ListOrdered : mode === "auto" ? Zap : Hand;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <UnstyledButton
            type="button"
            data-hit
            data-mode-picker=""
            aria-label={`Work mode: ${t(`bot.mode_${mode}`)}`}
            className={cn(
              "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-footnote transition-colors hover:bg-surface",
              mode === "plan" ? "text-accent-link" : mode === "auto" ? "text-status-warning-text" : "text-composer-muted hover:text-composer-foreground",
            )}
          >
            <ModeIcon className="icon-sm shrink-0" aria-hidden />
            <span>{t(`bot.mode_${mode}`)}</span>
            <ChevronDown className="icon-sm shrink-0" aria-hidden />
          </UnstyledButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="w-72 max-w-[90vw]" onCloseAutoFocus={(event) => {
          // Setelah memilih, kembali mengetik: fokus ke area tulis, bukan ke tombol pemilih.
          const editor = document.querySelector<HTMLElement>("[data-composer-input]");
          if (editor) {
            event.preventDefault();
            editor.focus();
          }
        }}>
          <DropdownMenuRadioGroup value={mode} onValueChange={(value) => void choose(value as WorkMode)}>
            {modes.map((item) => (
              <DropdownMenuRadioItem key={item} value={item} className="items-start gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-body">{t(`bot.mode_${item}`)}</span>
                  <span className="block text-footnote text-muted-foreground">{t(`bot.modeHint_${item}`)}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirmAuto}
        onOpenChange={setConfirmAuto}
        title="Turn on Auto mode?"
        description="In Auto, Works runs safe file and command actions without asking, inside your allowed folders, and keeps a copy so you can roll back. It still asks before anything outside your allowed folders, anything that uses the network, secrets, or other apps. You can stop it at any time."
        confirmLabel="Turn on Auto"
        cancelLabel="Cancel"
        onConfirm={async () => {
          await markAutoWarningSeen();
          await apply("auto");
        }}
      />
    </>
  );
}
