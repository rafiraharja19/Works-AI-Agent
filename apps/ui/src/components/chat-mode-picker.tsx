import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describeError } from "@/lib/describe-error";
import { setRuntimePendingMode, useConversationRuntime } from "@/lib/chat-store";
import { Check, ChevronDown, Hand, ListOrdered, Zap } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";
import { autoWarningSeen, markAutoWarningSeen, MODE_HINT, MODE_LABEL, workModeApi, type WorkMode } from "@/lib/work-mode";

/**
 * Pemilih mode pengerjaan (Fase 18.6; dipindah ke baris kontrol composer di 14b.10a-R): Manual / Plan / Auto per percakapan. Label mode selalu terlihat di tombol, juga saat Auto diwarisi.
 * Percakapan baru (belum ada id) menyimpan pilihan per runtime pane (tidak bocor antar pane). Saat giliran berjalan, mode di-poll agar perubahan oleh kartu Rencana
 * (Run in Manual / Run in Auto) langsung tampil.
 */
export function ChatModePicker({
  conversationId,
  runtimeKey,
  streaming,
}: {
  conversationId: string | null;
  runtimeKey?: string | null;
  streaming: boolean;
}) {
  const queryClient = useQueryClient();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const key = ["work-mode", conversationId ?? "new"] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<WorkMode> => (conversationId ? (await workModeApi.get(conversationId)).mode : (await workModeApi.lastMode()).last_mode),
    refetchInterval: streaming ? 2000 : false,
    retry: false,
  });
  const runtime = useConversationRuntime(!conversationId && runtimeKey ? runtimeKey : null);
  const [confirmAuto, setConfirmAuto] = useState(false);
  const mode = !conversationId && runtimeKey && runtime.pendingMode ? runtime.pendingMode : (query.data ?? "manual");

  useEffect(() => {
    if (!streaming) void queryClient.invalidateQueries({ queryKey: key });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat giliran selesai
  }, [streaming]);

  const apply = async (next: WorkMode) => {
    try {
      if (conversationId) {
        await workModeApi.set(conversationId, next);
        queryClient.setQueryData(key, next);
      } else if (runtimeKey) {
        setRuntimePendingMode(runtimeKey, next);
      } else {
        await workModeApi.setLastMode(next);
        queryClient.setQueryData(key, next);
      }
    } catch (error) {
      notify.error(describeError(error).title || "Could not change the mode.");
    }
  };
  const choose = async (next: WorkMode) => {
    if (next === mode) return;
    if (next === "auto" && !(await autoWarningSeen())) setConfirmAuto(true);
    else void apply(next);
  };

  if (query.isError) return null;
  const modes: WorkMode[] = ["manual", "plan", "auto"];
  const MODE_ICON = { manual: Hand, plan: ListOrdered, auto: Zap } as const;
  const ModeIcon = MODE_ICON[mode];
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <UnstyledButton
            ref={triggerRef}
            type="button"
            data-hit
            data-mode-picker=""
            aria-label={`Work mode: ${MODE_LABEL[mode]}`}
            className={cn(
              "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-footnote transition-colors hover:bg-surface",
              mode === "plan" ? "text-accent-link" : mode === "auto" ? "text-status-warning-text" : "text-composer-muted hover:text-composer-foreground",
            )}
          >
            <ModeIcon className="icon-sm shrink-0" aria-hidden />
            <span>{MODE_LABEL[mode]}</span>
            <ChevronDown className="icon-sm shrink-0" aria-hidden />
          </UnstyledButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top" className="w-[236px] max-w-[90vw]" onCloseAutoFocus={(event) => {
          // Setelah memilih, kembali mengetik di composer pane ini, bukan pane pertama di dokumen.
          const scope = triggerRef.current?.closest("[data-pane-group], [data-chat-composer]") ?? document;
          const editor = scope.querySelector<HTMLElement>("[data-composer-input]");
          if (editor) {
            event.preventDefault();
            editor.focus();
          }
        }}>
          <DropdownMenuRadioGroup value={mode} onValueChange={(value) => void choose(value as WorkMode)}>
            {modes.map((item) => {
              const Icon = MODE_ICON[item];
              return (
                <DropdownMenuRadioItem
                  key={item}
                  value={item}
                  className="items-start pl-2 [&>span:first-child]:hidden"
                >
                  <Icon className="mt-0.5" aria-hidden data-mode-icon={item} />
                  <span className="min-w-0 flex-1">
                    <span className="block">{MODE_LABEL[item]}</span>
                    <span className="block text-caption leading-[1.35] text-muted-foreground">{MODE_HINT[item]}</span>
                  </span>
                  {item === mode ? <Check className="mt-0.5 ml-auto text-accent-link" aria-hidden data-mode-check="" /> : null}
                </DropdownMenuRadioItem>
              );
            })}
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
