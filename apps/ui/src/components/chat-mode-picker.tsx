import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { notify } from "@/lib/notify";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { describeError } from "@/lib/describe-error";
import { refreshConversationList, setRuntimePendingMode, useConversationRuntime } from "@/lib/chat-store";
import { Check, ChevronDown, Hand, ListOrdered, TriangleAlert, Zap } from "lucide-react";
import { isRemoteBrowser } from "@/lib/api";
import { useChatMode } from "@/lib/full-access";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UnstyledButton } from "@/components/ui/unstyled";
import { cn } from "@/lib/utils";
import { autoWarningSeen, markAutoWarningSeen, MODE_HINT, MODE_LABEL, WORK_MODES, workModeApi, type WorkMode } from "@/lib/work-mode";

/** Peringatan Auto pertama kali (31d), dipakai pemilih mode dan pesan `/auto` di composer (38.2b2). */
export function AutoModeConfirm(props: { open: boolean; onOpenChange: (open: boolean) => void; onConfirm: () => Promise<void> | void }) {
  return (
    <ConfirmDialog
      {...props}
      title="Turn on Auto mode?"
      description="In Auto, Works runs safe file and command actions without asking, inside your allowed folders, and keeps a copy so you can roll back. It still asks before anything outside your allowed folders, anything that uses the network, secrets, or other apps. You can stop it at any time."
      confirmLabel="Turn on Auto"
      cancelLabel="Cancel"
    />
  );
}

/**
 * Pemilih mode pengerjaan (Fase 18.6; dipindah ke baris kontrol composer di 14b.10a-R): Manual / Plan / Auto / Full access (31d.2, tanpa dialog) per percakapan. Label mode selalu terlihat di tombol, juga saat Auto diwarisi.
 * Percakapan baru (belum ada id) menyimpan pilihan per runtime pane (tidak bocor antar pane). Saat giliran berjalan, mode di-poll agar perubahan oleh kartu Rencana
 * (Run in Manual / Run in Auto) langsung tampil.
 */
export function ChatModePicker({
  conversationId,
  runtimeKey,
  streaming,
  iconOnly = false,
}: {
  conversationId: string | null;
  runtimeKey?: string | null;
  streaming: boolean;
  /** 38.2r: composer terlipat — hanya ikon; nama mode tetap di tooltip dan label pembaca layar. */
  iconOnly?: boolean;
}) {
  const queryClient = useQueryClient();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const key = ["work-mode", conversationId ?? "new"] as const;
  const chat = useChatMode(conversationId, { poll: streaming });
  const runtime = useConversationRuntime(!conversationId && runtimeKey ? runtimeKey : null);
  const [confirmAuto, setConfirmAuto] = useState(false);
  const mode = !conversationId && runtimeKey && runtime.pendingMode ? runtime.pendingMode : chat.mode;

  useEffect(() => {
    if (!streaming) void queryClient.invalidateQueries({ queryKey: key });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat giliran selesai
  }, [streaming]);

  const apply = async (next: WorkMode) => {
    try {
      if (conversationId) {
        await workModeApi.set(conversationId, next);
        queryClient.setQueryData(key, next);
        void refreshConversationList(); // lencana Recents membaca `work_mode` dari daftar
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

  if (chat.isError) return null;
  const MODE_ICON = { manual: Hand, plan: ListOrdered, auto: Zap, full_access: TriangleAlert } as const;
  // Jangan tawarkan yang pasti ditolak backend (ADR 31d "Kontrol UI").
  const remote = isRemoteBrowser();
  const lockAll = remote ? "Mode can only be changed in the desktop app." : chat.row?.bot_id ? "Set on the Bot. Change it in Settings > Teams & bots." : null;
  const fullBlocked = remote
    ? "Turn on from the desktop app."
    : !conversationId
      ? "Send a first message, then turn it on."
      : chat.row?.bot_id
        ? null // seluruh pemilih sudah dikunci `lockAll`
        : chat.row?.origin_channel === "email" || chat.row?.origin_channel === "webhook"
          ? "Not available for chats started by email or another app."
          : null;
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
            title={iconOnly ? `Work mode: ${MODE_LABEL[mode]}` : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full text-footnote transition-colors hover:bg-surface",
              iconOnly ? "w-8 justify-center" : "px-2.5",
              mode === "full_access" ? "bg-status-warning-bg font-semibold text-status-warning-text hover:bg-status-warning-bg" : mode === "plan" ? "text-accent-link" : mode === "auto" ? "text-status-warning-text" : "text-composer-muted hover:text-composer-foreground",
            )}
          >
            <ModeIcon className="icon-sm shrink-0" aria-hidden />
            {iconOnly ? null : (
              <>
                <span>{MODE_LABEL[mode]}</span>
                <ChevronDown className="icon-sm shrink-0" aria-hidden />
              </>
            )}
          </UnstyledButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="w-[236px] max-w-[90vw]" onCloseAutoFocus={(event) => {
          // Setelah memilih, kembali mengetik di composer pane ini, bukan pane pertama di dokumen.
          const scope = triggerRef.current?.closest("[data-pane-group], [data-chat-composer]") ?? document;
          const editor = scope.querySelector<HTMLElement>("[data-composer-input]");
          if (editor) {
            event.preventDefault();
            editor.focus();
          }
        }}>
          <DropdownMenuRadioGroup value={mode} onValueChange={(value) => void choose(value as WorkMode)}>
            {WORK_MODES.map((item) => {
              const Icon = MODE_ICON[item];
              const blocked = item === "full_access" && item !== mode ? fullBlocked : null;
              return (
                <DropdownMenuRadioItem
                  key={item}
                  value={item}
                  disabled={!!blocked || !!lockAll}
                  className="items-start pl-2 [&>span:first-child]:hidden"
                >
                  <Icon className="mt-0.5" aria-hidden data-mode-icon={item} />
                  <span className="min-w-0 flex-1">
                    <span className="block">{MODE_LABEL[item]}</span>
                    <span className="block text-caption leading-[1.35] text-muted-foreground">{blocked ?? MODE_HINT[item]}</span>
                  </span>
                  {item === mode ? <Check className="mt-0.5 ml-auto text-accent-link" aria-hidden data-mode-check="" /> : null}
                </DropdownMenuRadioItem>
              );
            })}
          </DropdownMenuRadioGroup>
          {lockAll ? <p className="px-2 py-1 text-caption text-muted-foreground">{lockAll}</p> : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <AutoModeConfirm
        open={confirmAuto}
        onOpenChange={setConfirmAuto}
        onConfirm={async () => {
          await markAutoWarningSeen();
          await apply("auto");
        }}
      />
    </>
  );
}
